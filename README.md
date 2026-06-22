# SAP Learning Scraper

A Google Chrome extension designed to seamlessly scrape and export content from [SAP Learning](https://learning.sap.com/) courses and [SAP Help Portal](https://help.sap.com/) documentation into a single, comprehensive Markdown file.

## Features

- **Multi-Site Support**: Works on both `learning.sap.com` and `help.sap.com`.
- **Automated Navigation**: Automatically finds all links in the sidebar/navigation menu for a specific course or guide and visits them sequentially.
- **Smart Content Extraction**: Isolates the main content area while stripping away noise such as navigation bars, sidebars, interactive demos, videos, and feedback widgets.
- **Rich Markdown Conversion**: Converts HTML into clean Markdown formatting. It handles headers, lists, tables, bold/italic text, code blocks, and images.
- **SAP Callouts**: Intelligently formats SAP-specific note, tip, caution, and warning callouts as Markdown blockquotes.
- **Single File Export**: Combines all chapters/lessons into one large Markdown document, separated by horizontal rules, and automatically downloads it to your machine.

## Installation

Since this extension is not currently published on the Chrome Web Store, you can install it locally as an "unpacked extension":

1. Clone or download this repository to your local machine.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** by toggling the switch in the top right corner.
4. Click on the **Load unpacked** button in the top left.
5. Select the `SAP-Learning-Hub-Scraper` directory containing the `manifest.json` file.
6. The extension should now appear in your list of installed extensions. Pin it to your toolbar for easy access!

## Usage

1. Open a new tab and navigate to a course on **learning.sap.com** or a guide on **help.sap.com**.
2. Make sure you are on a page where the course/guide navigation menu is visible.
3. Click the **SAP Learning Scraper** extension icon in your toolbar to open the popup.
4. Click **Start**.
5. The extension will begin visiting each page in the course sequentially. You can monitor the progress in the popup or let it run in the background.
6. Once it reaches the end, a `.md` file containing the entire course content will automatically download to your computer.

_Note: You can stop the process at any time by clicking **Stop** in the popup. It will download the content it has scraped up to that point._

## Permissions Required

- `activeTab`: To read the URL and ensure you are on a supported SAP site.
- `scripting`: To inject the scraping and Markdown conversion scripts into the page.
- `tabs`: To automatically navigate through the course pages.
- `downloads`: To save the final generated `.md` file to your computer.

---
_Disclaimer: This tool is for personal educational use. Please respect SAP's Terms of Service and Copyright policies when downloading and storing content._
