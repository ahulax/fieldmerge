# Fieldmerge

Mail merge for Word (.docx) from your notes. Fill your own Word templates with note properties: invoices, contracts, letters or certificates.

Write markers such as `{client}` in a Word file. Fieldmerge puts the values from your note in their place and saves a new Word file in your vault. Your template and your notes are not changed.

![Fill a template from one note](docs/fill-one-note.png)

## Install

1. Open **Settings > Community plugins > Browse**.
2. Search for **Fieldmerge**.
3. Select **Install**, then **Enable**.

Directory page: https://community.obsidian.md/plugins/fieldmerge

## Fill a template from one note

1. In Word, write property names in braces where the values should go. Example: `Dear {contact}, the total is {total}.`
2. Save the file as .docx in your vault folder.
3. Open the note that has the values as properties.
4. Run the command **Fill a Word template from this note**, or right-click the note and choose **Fill a Word template**.
5. Choose the template. Missing fields are listed at the top.
6. Select **Save Word file**. The new file is in the folder "Word documents". You can change the folder in the settings.

No template yet? Run **Create sample Word templates**. You get a contract, an invoice and a certificate. The contract is only a sample. Have a professional check it before you use it.

To see Word files in the file list, go to **Settings > Files and links** and turn on **Show all file types**. In older app versions it is called **Detect all file extensions**.

## Fill a template for many notes (paid)

From a folder:

1. Right-click a folder and choose **Fill a Word template for every note**.
2. Choose the template and a file name, for example `{client} - {date}`.
3. Check the list. It shows every file name, and marks notes with missing fields.
4. Untick the notes you do not want, then select **Save**. You can cancel at any time. Files that are already saved stay.

![Check the list before you save](docs/fill-a-folder.png)

From a base:

1. Open the base and add a view with the layout **Word documents**.
2. Set the filter and the sort of that view.
3. Select **Fill a Word template for these notes**. You get one Word file for each row, in the same order.

![A base with the Word documents view](docs/fill-a-base.png)

## Markers

| Marker | Result |
| --- | --- |
| `{client}` | The property "client". Upper and lower case do not matter. |
| `{address.city}` | A value inside a nested property. |
| `{file.name}` | The name of the note. |
| `{today}` | Today's date. |
| `{formula.total}` | A formula of the base. Works only when you start from a base. |
| `{items[]}` | In a table row: the row repeats for each item in the list (paid). |

- Dates use the format from the settings. In file names they stay as 2026-01-31.
- Checkboxes become "Yes" or "No". You can change both words.
- Lists become one line with commas. Links become plain text.
- Numbers stay as they are in the note.

For repeating rows, put several lists in one row. `{items[]}` and `{prices[]}` in the same row give one row for each item with its price.

## Free and paid

**Payment is required for full access.** The full version is 15 USD, one payment.

Free, without limits:

- Fill a template from one note at a time
- The list of missing fields before you save
- The sample templates

Paid:

- Fill a template for every note in a folder
- Fill a template for every row of a base
- Repeating table rows. In the free version, the whole list goes into one row.

[Buy a license](https://gumroad.com/l/tvvzrd), then paste the key in the settings and select **Unlock**.

## Network use

Fieldmerge connects to the internet in one case only: when you select **Unlock**. It then sends your license key and the product ID to Gumroad (api.gumroad.com) to check the key. After that it works offline. Your notes and documents never leave your device. There is no tracking. The **Buy a license** button opens the shop page in your browser.

## Good to know

- Existing files are never replaced. If a name is in use, the new file gets a number, for example "Acme (2).docx".
- Only .docx files work. Save .doc files and files with a password as normal .docx files first.
- Markers work in the text, tables, text boxes, headers, footers, footnotes and endnotes. They do not work in charts, SmartArt or link addresses.
- A marker must be in one paragraph.
- Values go in as plain text. Bold text, images and Markdown are not converted.
- Tested in the desktop app 1.12.7 on macOS, and in its mobile preview mode. Not tested on a real phone or tablet, on Windows or on Linux.

## Development

```
npm ci --ignore-scripts
npm run check
```

This runs the lint, type check, tests and build.

Built by an AI agent and tested in the app.

## Credits

- [fflate](https://github.com/101arrowz/fflate) by Arjun Barrett, MIT license, reads and writes the .docx container.

Fieldmerge has the MIT license. Word is a trademark of Microsoft. Fieldmerge is not connected with Microsoft or Gumroad.
