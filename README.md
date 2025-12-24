# Gemini Image Downloader

A Chrome extension to batch download all AI-generated images from [Gemini My Stuff](https://gemini.google.com/u/1/mystuff) page or any Gemini session page.

## Features

- 🔍 **Scan Images** - Automatically detect all generated images on the page
- ✅ **Select/Deselect** - Choose which images to download with select all/deselect all options
- 📥 **Batch Download** - Download selected images in high resolution
- 📊 **Progress Tracking** - Real-time download progress display
- 🔗 **Session Support** - Download images directly from any Gemini session (e.g., `/app/{sessionId}`)

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top right)
4. Click **Load unpacked** and select the project folder

## Usage

### From My Stuff Page
1. Open [Gemini My Stuff](https://gemini.google.com/u/1/mystuff) page
2. Click the extension icon in Chrome toolbar
3. Click **Scan Images** to detect all images
4. Select/deselect images as needed
5. Click **Download All** to start downloading

### From Session Page
1. Open any Gemini session page (e.g., `https://gemini.google.com/u/1/app/acc45674502d69bd`)
2. Click the extension icon in Chrome toolbar
3. Click **Scan Images** to detect images in the conversation
4. Select/deselect images as needed
5. Click **Download All** to download in original resolution

## How it Works

The extension:
1. Scans the page for `.library-item-card` elements containing generated images
2. Clicks each card to open the image detail view
3. Finds and clicks the native download button (`mat-icon[fonticon="download"]`)
4. Returns to the list and repeats for each selected image

## Files

```
gemini-image-download/
├── manifest.json      # Extension configuration
├── popup.html         # Popup UI
├── popup.css          # Styles
├── popup.js           # Main logic
├── content.js         # Content script
├── background.js      # Service worker
└── icons/             # Extension icons
```

## Requirements

- Google Chrome browser
- Logged into Google account with Gemini access

## License

MIT License
