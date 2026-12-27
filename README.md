# Local Form Builder

[![GitHub Pages](https://github.com/ttomohisa/htmlapps-local-form-builder/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ttomohisa/htmlapps-local-form-builder/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Single HTML](https://img.shields.io/badge/distribution-single%20HTML-16624F)](https://ttomohisa.github.io/htmlapps-local-form-builder/)

[日本語版 README](README.ja.md)

A privacy-focused form builder that runs in the browser, exports each form as a portable single HTML file, and keeps responses on the device instead of sending them to a cloud form service.

## 🚀 Live demo

### [Open Local Form Builder on GitHub Pages](https://ttomohisa.github.io/htmlapps-local-form-builder/)

GitHub Pages delivers the initial Builder HTML. Form design, preview, validation, generated-form export, response storage, CSV/JSON export, and printing are processed locally in the browser. The app does not upload your form content or responses to a server.

[![Local Form Builder screenshot](assets/screenshot-en.png)](https://ttomohisa.github.io/htmlapps-local-form-builder/)

Help and replacement confirmations keep the background still while their content scrolls inside the dialog. On phones, the Add field list scrolls above the bottom navigation so choices stay reachable in short windows. The previous-draft startup choice is unchanged.

## Features

- **Build practical forms visually** — Add fourteen core field types for inspections, reception sheets, surveys, checklists, and interviews.
- **Edit where you are looking** — Select a field and edit its question, type, choices, required state, defaults, and validation directly on the form card. Choice additions stay unique after deletion; blank/duplicate renames are restored when you leave the input. Choice edits retain valid selections and keep selection-count limits within the available choices.
- **Place fields naturally** — Click to append, drag a new field into a specific position, or reorder existing fields with an explicit drag handle.
- **Start faster with templates** — Use built-in Blank, Event reception, Site inspection, Survey, Checklist, and Interview sheet starters.
- **Export a real standalone form** — Save the form as one `.html` file containing its UI, validation, local response workflow, history, CSV/JSON tools, and print styles.
- **Keep responses on the device** — Generated forms probe IndexedDB and localStorage before using them and clearly warn when only memory storage is available.
- **Take data out explicitly** — Export spreadsheet-friendly CSV, create a complete JSON backup, restore in Add or Replace mode, or print a blank / completed form.
- **Continue editing later** — The Builder can auto-save its draft locally and safely re-import a previously exported Local Form Builder HTML without executing the imported document.
- **Private by design** — No account, analytics, telemetry, CDN assets, remote fonts, or runtime external requests. The standalone runtime uses `connect-src 'none'`.
- **Japanese / English, desktop / mobile** — The desktop Fields and Settings panels line up without limiting the height of the form. On phones, the Form, Fields, and Settings & export tabs switch work areas, and Help includes phone controls.

## Quick start

### Use the web demo

Just [open the demo](https://ttomohisa.github.io/htmlapps-local-form-builder/). No installation or account is required.

### Use the standalone Builder

1. Download the readable Builder HTML from [Releases](https://github.com/ttomohisa/htmlapps-local-form-builder/releases), or build `dist/index.html` locally.
2. Open the downloaded or built file in a current browser.
3. Design a form and choose **Export HTML**.
4. Copy the generated form HTML to the PC, phone, or tablet where it will be used.

### Use it fully offline (advanced)

1. Download or clone this repository.
2. Double-click `build-standalone.bat` on Windows.
3. Copy `dist/index.html` wherever you need it.
4. Open that single file later without an internet connection.

Python, Node.js, and a local web server are not required for the standard Windows build. The builder uses Windows PowerShell and the Browser Kitty single-HTML template pipeline.

## Usage

On a phone, use **Form**, **Fields** and **Settings & export** at the bottom. Start with **Add field**; the picker supports keyboard navigation and Escape returns focus to its opener. Use **?** for instructions and expand **About this app** at the end for the version, MIT license and UTC build time.

1. Start from a blank form or choose one of the six built-in templates.
2. Add fields from **Add field** or the left field palette. On desktop, you can drag a field type directly to the position you want.
3. Select a field on the canvas to edit it in place. Choice fields expose their options directly below the question.
4. Open **Advanced settings** for helper text, placeholders, initial values, and applicable validation rules.
5. Switch to **Preview** to try the form with real controls. Use **Check input** to run the same validation model used by exported forms. Optional radio questions have **Clear selection** to leave them unanswered; **Reset input** still restores defaults.
6. In **Settings** (**Settings & export** on a phone), choose the entry mode if needed, edit the output filename, then choose **Export HTML**.
7. Give the generated `.html` file to anyone who needs to open it offline. Responses are stored in the browser on the device that collected them, when storage is available. They are not sent back to the author automatically.
8. Use **Response history** to search, edit, duplicate, delete, print, export CSV, or save/restore a JSON backup.
9. To revise an exported form later, use **Import from HTML** in the Builder. The imported HTML is not executed; only the embedded `local-form-schema` JSON is read. Imported field identifiers are treated as data when the Builder renders them.

### Compare before distributing a revision

In **Settings** (**Settings & export** on a phone), open **Compare with a distributed form** beneath **Export HTML** and choose the earlier exported HTML for this same form. Review the previous and current settings for added, removed, or changed fields, relative order, and form settings. Editing the draft updates the comparison while it’s open. Long values may be shortened on screen.

Comparison does not import the file, replace the draft, inspect responses, or change the exported HTML. The old HTML must belong to the same form and include its stable field IDs; an independently created form with the same title is not a match. Use an HTML export up to 10 MiB and 500 fields. Close the section or choose **Clear comparison** to forget the selected file. Keep the old HTML if you want to compare again later.

### Release downloads

A version-increasing merge into main triggers release verification. After it passes, the release workflow tags the actual main commit and publishes the readable HTML, self-extracting HTML, ZIP and checksums. It does not retarget existing tags or overwrite a published release. GitHub Pages deploys separately.

### Field types

| Group | Fields |
| --- | --- |
| Input | Text, Textarea, Email, Phone, Number, Date, Time |
| Choice | Radio, Select, Checkbox, Checkbox group |
| Layout | Heading, Explanatory text, Divider |

### Validation

| Field | Validation |
| --- | --- |
| All input fields | Required |
| Text / Textarea / Email / Phone | Minimum / maximum length |
| Email | Email format |
| Number | Minimum / maximum / step |
| Date | Earliest / latest date |
| Checkbox group | Minimum / maximum selections |

### Entry modes

- **Normal** — After saving, show the saved timestamp, response count, Next response, and Response history actions.
- **Continuous** — Show a short completion message, reset the form, and return to the next entry automatically. This is useful for reception desks and kiosk-style surveys.

Continuous mode changes the workflow only; it is not an access-control or security feature.

## Response export and backup

Generated forms provide two intentionally different outputs:

- **CSV** is for viewing and analysis. It uses UTF-8 BOM, CRLF line endings, correct CSV escaping, unique headers for duplicate labels, and spreadsheet-formula injection protection.
- **JSON backup** is for complete backup and restore. It includes form metadata, the form schema, and all saved responses.

JSON restore supports **Add** and **Replace** modes. Add skips response IDs already present. Replace validates the backup before replacing the current history. Backups for another form or an unsupported format are rejected before local data is changed.

## Publish with GitHub Pages

The repository includes the Browser Kitty template workflow for building and deploying the standalone app.

1. Push the repository to GitHub as `htmlapps-local-form-builder`.
2. Open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Push to `main`, or manually run the Pages workflow from the Actions tab.
4. After a successful deployment, the demo is available at `https://ttomohisa.github.io/htmlapps-local-form-builder/`.

The deployed page still performs the actual form design and response processing locally in the browser.

## Development and build layout

```text
.
├─ src/index.template.html       # Editable application source
├─ app.config.json               # App metadata and build settings
├─ dependencies.json             # Runtime dependency declaration (currently empty)
├─ dependencies.lock.json        # Dependency lock file
├─ assets/
│  ├─ favicon.svg
│  ├─ screenshot.png
│  └─ screenshot-en.png
├─ build-standalone.bat          # Windows build entry point
├─ build-standalone.ps1          # Standalone HTML builder
├─ scripts/                      # Repository / standalone verification
└─ dist/
   ├─ index.html                 # Readable standalone Builder
   └─ index.self-extract.html    # Compressed self-extracting Builder
```

Before changing implementation, read:

1. `AGENTS.md`
2. `APP_SPEC.md`
3. `docs/ARCHITECTURE.md`
4. `docs/LLM_WORKFLOW.md`

Do not edit generated files in `dist/` manually.

## Build

On Windows 10/11:

```bat
build-standalone.bat
```

The standard template build checks the repository contract, generates the readable standalone HTML, creates the self-extracting variant, and verifies the outputs.

Expected artifacts:

```text
dist/
├─ index.html
├─ index.self-extract.html
├─ dependency-manifest.json
├─ build-size-report.json
├─ self-extract-manifest.json
└─ .nojekyll
```

While a generated form is saving, input and conflicting actions are temporarily disabled to prevent duplicate responses. If saving fails, your answers remain available for retry.

## Privacy and runtime network protection

The Builder and generated forms are designed for fully local processing:

- The Content Security Policy contains `connect-src 'none'`.
- There are no third-party runtime libraries, CDN assets, external fonts, analytics, or telemetry.
- Form schemas, Preview input, responses, CSV data, JSON backups, and imported HTML are processed in the browser.
- Builder draft auto-save and generated-form response storage are separate local-storage workflows.
- Generated forms test storage with a real write/read/delete round trip before claiming persistent storage is available.
- If persistent storage is unavailable, the generated form falls back to memory and shows a visible warning.

The GitHub Pages version requires the initial page request. For use with the network disconnected, open the generated `dist/index.html` locally.

## Limitations

- Local Form Builder is not a cloud form service. It does not provide accounts, server-side response collection, shared dashboards, email notifications, webhooks, or automatic cloud synchronization.
- Conditional logic and calculated fields are not supported.
- Photo, signature, QR/barcode, GPS, and file-upload fields are not supported.
- Browser-managed storage can be cleared by browser settings, private-browsing behavior, or device cleanup. Use JSON backup for important response history.
- `file://` storage behavior can differ by browser. The generated form performs a capability test instead of assuming persistence.
- The app is not intended to store passwords, authentication secrets, payment-card data, or similar high-sensitivity credentials.
- Large response histories are still subject to browser storage and device-memory limits.

## Dependencies

Local Form Builder has **no third-party runtime dependency**. The application and generated forms use browser APIs and the Browser Kitty single-HTML template infrastructure.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for repository notices.

## Contributing

Bug reports and feature proposals are welcome through GitHub Issues. See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidance.

## License

Copyright © 2026 ttomohisa

Licensed under the [MIT License](LICENSE).

## Version and licensing

In Help, open **About this app** for the version, UTC build time, full app license and source address. This works even in a saved HTML file with no connection. **Copy version info** copies only public build details. Input and filenames stay out of the clipboard. The exported HTML includes the license for the viewer code. The original rights holders retain their rights in the supplied content.

## v1.1.1

Show the field confirmation in the header. The new field can be edited or duplicated immediately, including after rotation. The English field count now uses the singular for one field.

## v1.1.2

Input fields, text areas and menus now expose their field names in the form preview.
