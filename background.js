// Background service worker for Gemini Image Downloader
// Handles downloads and cross-origin requests

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'downloadImage') {
        handleImageDownload(request.url, request.filename)
            .then(result => sendResponse(result))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true; // Keep channel open for async response
    }
});

async function handleImageDownload(url, filename) {
    try {
        const downloadId = await chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: false
        });

        return { success: true, downloadId };
    } catch (error) {
        console.error('Download failed:', error);
        return { success: false, error: error.message };
    }
}

// Log when extension is installed or updated
chrome.runtime.onInstalled.addListener((details) => {
    console.log('Gemini Image Downloader installed:', details.reason);
});
