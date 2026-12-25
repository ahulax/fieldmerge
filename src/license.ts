import type { RequestUrlParam, RequestUrlResponse } from 'obsidian';

export const GUMROAD_PRODUCT_ID = 'XtXA5hlWGLLAIh_4tQ3ssg==';
export const BUY_URL = 'https://gumroad.com/l/tvvzrd';
export const PRICE = '15 USD';

const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';

export type RequestFunction = (request: RequestUrlParam) => Promise<Pick<RequestUrlResponse, 'status' | 'text'>>;

export interface LicenseResult {
	unlocked: boolean;
	message: string;
}

interface GumroadAnswer {
	success?: unknown;
	message?: unknown;
	purchase?: {
		refunded?: unknown;
		chargebacked?: unknown;
		disputed?: unknown;
		dispute_won?: unknown;
	};
}

function readAnswer(text: string): GumroadAnswer | null {
	try {
		const answer: unknown = JSON.parse(text);
		return typeof answer === 'object' && answer !== null ? answer : null;
	} catch {
		return null;
	}
}

/**
 * Asks Gumroad once whether a license key is valid. Runs only when the user presses "Unlock".
 * Sends the product ID and the key, nothing else.
 */
export async function verifyLicense(key: string, request: RequestFunction): Promise<LicenseResult> {
	const trimmed = key.trim();
	if (trimmed === '') return { unlocked: false, message: 'Paste your license key first.' };

	let response: Pick<RequestUrlResponse, 'status' | 'text'>;
	try {
		response = await request({
			url: VERIFY_URL,
			method: 'POST',
			contentType: 'application/x-www-form-urlencoded',
			body: new URLSearchParams({
				product_id: GUMROAD_PRODUCT_ID,
				license_key: trimmed,
				increment_uses_count: 'false',
			}).toString(),
			throw: false,
		});
	} catch {
		return { unlocked: false, message: 'Could not reach Gumroad. Check your internet connection and try again.' };
	}

	const answer = readAnswer(response.text);
	if (response.status >= 500 || response.status === 429 || !answer) {
		return { unlocked: false, message: 'Gumroad cannot check keys right now. Try again in a few minutes.' };
	}
	if (answer.success !== true && typeof answer.message === 'string' && /disabled/i.test(answer.message)) {
		return { unlocked: false, message: 'This license key has been turned off.' };
	}
	if (answer.success !== true || !answer.purchase) {
		return { unlocked: false, message: 'This license key is not valid for Fieldmerge. Copy it again from your Gumroad receipt.' };
	}
	const { refunded, chargebacked, disputed, dispute_won: disputeWon } = answer.purchase;
	if (refunded === true) {
		return { unlocked: false, message: 'This order was refunded, so the key no longer works.' };
	}
	if ((chargebacked === true || disputed === true) && disputeWon !== true) {
		return { unlocked: false, message: 'The payment for this order was disputed, so the key does not work.' };
	}
	return { unlocked: true, message: 'Unlocked. Thank you. From now on this works offline.' };
}
