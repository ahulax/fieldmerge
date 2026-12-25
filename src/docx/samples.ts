import { strToU8, zipSync, type Zippable } from 'fflate';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export interface SampleTemplate {
	fileName: string;
	build: () => Uint8Array<ArrayBuffer>;
}

interface PageOptions {
	landscape?: boolean;
	header: string;
	footer: string;
}

function escapeXml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface TextOptions {
	style?: 'Title' | 'Heading1' | 'Small';
	bold?: boolean;
	center?: boolean;
	/** Font size in points. */
	size?: number;
	/** Space after the paragraph in points. */
	after?: number;
}

function paragraph(text: string, options: TextOptions = {}): string {
	const paragraphProps = [
		options.style ? `<w:pStyle w:val="${options.style}"/>` : '',
		options.after === undefined ? '' : `<w:spacing w:after="${options.after * 20}"/>`,
		options.center ? '<w:jc w:val="center"/>' : '',
	].join('');
	const size = options.size ? options.size * 2 : 0;
	const runProps = [options.bold ? '<w:b/>' : '', size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : ''].join('');
	const run = `<w:r>${runProps ? `<w:rPr>${runProps}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
	return `<w:p>${paragraphProps ? `<w:pPr>${paragraphProps}</w:pPr>` : ''}${run}</w:p>`;
}

function table(widths: number[], rows: string[][], headerRow: boolean): string {
	const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
		.map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`)
		.join('');
	const total = widths.reduce((sum, width) => sum + width, 0);
	const body = rows
		.map((cells, index) => {
			const bold = headerRow && index === 0;
			const shade = bold ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : '';
			const content = cells
				.map(
					(cell, column) =>
						`<w:tc><w:tcPr><w:tcW w:w="${widths[column] ?? 0}" w:type="dxa"/>${shade}</w:tcPr>${paragraph(cell, { bold, after: 0 })}</w:tc>`,
				)
				.join('');
			return `<w:tr>${content}</w:tr>`;
		})
		.join('');
	return (
		`<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders>` +
		'<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/>' +
		'<w:bottom w:w="80" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
		`<w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${body}</w:tbl>` +
		paragraph('', { after: 6 })
	);
}

const STYLES =
	`<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr>` +
	'<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/>' +
	'</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
	'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
	'<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>' +
	'<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="60"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
	'<w:style w:type="paragraph" w:customStyle="1" w:styleId="Small"><w:name w:val="Small"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:color w:val="595959"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>' +
	'</w:styles>';

function buildDocx(body: string, page: PageOptions): Uint8Array<ArrayBuffer> {
	const size = page.landscape
		? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
		: '<w:pgSz w:w="11906" w:h="16838"/>';
	const section =
		'<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/>' +
		`${size}<w:pgMar w:top="1440" w:right="1247" w:bottom="1247" w:left="1247" w:header="680" w:footer="567" w:gutter="0"/></w:sectPr>`;
	const files: Record<string, string> = {
		'[Content_Types].xml':
			'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
			'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
			`<Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/>` +
			`<Override PartName="/word/header1.xml" ContentType="${TYPE}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${TYPE}.footer+xml"/></Types>`,
		'_rels/.rels':
			'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
			`<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
		'word/document.xml': `<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}"><w:body>${body}${section}</w:body></w:document>`,
		'word/_rels/document.xml.rels':
			'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
			`<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/header" Target="header1.xml"/>` +
			`<Relationship Id="rId3" Type="${REL}/footer" Target="footer1.xml"/></Relationships>`,
		'word/styles.xml': STYLES,
		'word/header1.xml': `<w:hdr xmlns:w="${W_NS}">${paragraph(page.header, { style: 'Small' })}</w:hdr>`,
		'word/footer1.xml': `<w:ftr xmlns:w="${W_NS}">${paragraph(page.footer, { style: 'Small' })}</w:ftr>`,
	};
	const output: Zippable = {};
	for (const [name, xml] of Object.entries(files)) output[name] = strToU8(HEADER + xml);
	return zipSync(output);
}

function contract(): Uint8Array<ArrayBuffer> {
	const heading = (text: string): string => paragraph(text, { style: 'Heading1' });
	return buildDocx(
		[
			paragraph('Service agreement', { style: 'Title' }),
			table(
				[2600, 6800],
				[
					['Provider', '{provider}'],
					['Client', '{client}'],
					['Client address', '{client_address}'],
					['Start date', '{start_date}'],
					['End date', '{end_date}'],
				],
				false,
			),
			heading('1. Services'),
			paragraph('The provider will deliver this service to the client: {service}.'),
			heading('2. Price and payment'),
			paragraph('The price is {price} {currency}. The client pays within {payment_days} days of receiving an invoice.'),
			heading('3. Changes'),
			paragraph('Changes to the service, the dates or the price are agreed in writing by both sides.'),
			heading('4. Ending the agreement'),
			paragraph('Either side can end this agreement in writing. Work done up to that date is paid.'),
			heading('5. Signatures'),
			table([4700, 4700], [['For the provider: {provider}', 'For the client: {client}'], ['Date and signature:', 'Date and signature:']], false),
		].join(''),
		{
			header: 'SAMPLE. Have a qualified professional check this text before you use it.',
			footer: 'Agreement between {provider} and {client}',
		},
	);
}

function invoice(): Uint8Array<ArrayBuffer> {
	return buildDocx(
		[
			paragraph('Invoice {invoice_number}', { style: 'Title' }),
			table(
				[2600, 6800],
				[
					['From', '{provider}'],
					['Billed to', '{client}'],
					['Address', '{client_address}'],
					['Invoice date', '{invoice_date}'],
					['Due date', '{due_date}'],
				],
				false,
			),
			table([4900, 1300, 1600, 1600], [['Description', 'Quantity', 'Unit price', 'Amount'], ['{service}', '{quantity}', '{unit_price}', '{total}']], true),
			paragraph('Total due: {total} {currency}', { bold: true, size: 14 }),
			paragraph('Payment details: {payment_details}'),
		].join(''),
		{ header: '{provider}', footer: 'Invoice {invoice_number}' },
	);
}

function certificate(): Uint8Array<ArrayBuffer> {
	const line = (text: string, size: number, bold = false, after = 14): string => paragraph(text, { center: true, size, bold, after });
	return buildDocx(
		[
			line('', 20),
			line('Certificate of completion', 34, true, 26),
			line('This certifies that', 14),
			line('{student}', 30, true, 18),
			line('has completed the course', 14),
			line('{course}', 22, true, 18),
			line('{hours} hours, completed on {completion_date}', 14, false, 40),
			line('{teacher}', 14, true, 2),
			line('Teacher', 11),
		].join(''),
		{ landscape: true, header: '{school}', footer: 'Certificate for {student}' },
	);
}

export const SAMPLE_TEMPLATES: SampleTemplate[] = [
	{ fileName: 'Sample contract.docx', build: contract },
	{ fileName: 'Sample invoice.docx', build: invoice },
	{ fileName: 'Sample certificate.docx', build: certificate },
];
