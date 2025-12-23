// Content script for Gemini Image Downloader
// This script runs on Gemini pages and provides image collection utilities

(function () {
    'use strict';

    // Store discovered images and their metadata
    const discoveredImages = new Map();

    // Listen for messages from popup
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'getImages') {
            const images = collectAllImages();
            sendResponse({ images });
        } else if (request.action === 'downloadImage') {
            downloadImageViaApi(request.imageData).then(result => {
                sendResponse(result);
            });
            return true; // Keep channel open for async response
        } else if (request.action === 'getAtToken') {
            const token = getAtToken();
            sendResponse({ token });
        }
    });

    // Get the AT token needed for API calls
    function getAtToken() {
        // Method 1: From window object
        if (window.WIZ_global_data && window.WIZ_global_data.SNlM0e) {
            return window.WIZ_global_data.SNlM0e;
        }

        // Method 2: From script tags
        const scripts = document.querySelectorAll('script');
        for (const script of scripts) {
            const content = script.textContent;
            if (content && content.includes('SNlM0e')) {
                const match = content.match(/"SNlM0e":"([^"]+)"/);
                if (match) return match[1];
            }
            // Also try WIZ_global_data pattern
            if (content && content.includes('WIZ_global_data')) {
                const match = content.match(/SNlM0e['"]\s*:\s*['"]([\w\-]+)/);
                if (match) return match[1];
            }
        }

        // Method 3: From meta tags or data attributes
        const metaToken = document.querySelector('meta[name="at"]');
        if (metaToken) return metaToken.content;

        return null;
    }

    // Collect all images on the page
    function collectAllImages() {
        const images = [];
        const seen = new Set();
        const currentUrl = window.location.href;

        // Parse current URL for conversation context
        const urlMatch = currentUrl.match(/\/app\/([a-z0-9]+)/i);
        const currentConversationId = urlMatch ? urlMatch[1] : null;
        const hashMatch = currentUrl.match(/#([a-f0-9]+)$/i);
        const currentImageId = hashMatch ? hashMatch[1] : null;

        // Find all clickable image elements (for mystuff page)
        document.querySelectorAll('a[href*="/app/"]').forEach(link => {
            const img = link.querySelector('img');
            if (!img) return;

            const src = img.src;
            if (!src || seen.has(src)) return;
            if (!isValidGeminiImage(src)) return;

            seen.add(src);

            // Extract conversation ID and image ID from link
            const hrefMatch = link.href.match(/\/app\/([a-z0-9]+)(?:#([a-f0-9]+))?/i);
            const conversationId = hrefMatch ? hrefMatch[1] : currentConversationId;
            const imageId = hrefMatch && hrefMatch[2] ? hrefMatch[2] : null;

            images.push({
                thumbnailUrl: src,
                conversationId,
                imageId,
                alt: img.alt || 'Gemini Generated Image',
                linkHref: link.href
            });
        });

        // Also collect standalone images (for single image view)
        document.querySelectorAll('img').forEach(img => {
            const src = img.src;
            if (!src || seen.has(src)) return;
            if (!isValidGeminiImage(src)) return;

            seen.add(src);

            // Try to find parent link
            let parent = img.parentElement;
            let conversationId = currentConversationId;
            let imageId = currentImageId;

            for (let i = 0; i < 5 && parent; i++) {
                if (parent.tagName === 'A' && parent.href) {
                    const match = parent.href.match(/\/app\/([a-z0-9]+)(?:#([a-f0-9]+))?/i);
                    if (match) {
                        conversationId = match[1];
                        if (match[2]) imageId = match[2];
                    }
                }
                parent = parent.parentElement;
            }

            images.push({
                thumbnailUrl: src,
                conversationId,
                imageId,
                alt: img.alt || 'Gemini Generated Image'
            });
        });

        return images;
    }

    // Check if URL is a valid Gemini-generated image
    function isValidGeminiImage(url) {
        if (!url) return false;

        const validPatterns = [
            'lh3.googleusercontent.com',
            'lh4.googleusercontent.com',
            'lh5.googleusercontent.com',
            'lh6.googleusercontent.com'
        ];

        const isGoogleImage = validPatterns.some(p => url.includes(p));

        const excludePatterns = [
            'avatar',
            'profile',
            'icon',
            'logo',
            'favicon',
            'emoji',
            'badge',
            '/a/',  // Account photos
            'googleusercontent.com/a/'
        ];

        const isExcluded = excludePatterns.some(p => url.toLowerCase().includes(p.toLowerCase()));

        return isGoogleImage && !isExcluded;
    }

    // Download image using the Gemini API
    async function downloadImageViaApi(imageData) {
        try {
            const atToken = getAtToken();
            if (!atToken) {
                return { success: false, error: 'AT token not found' };
            }

            const { conversationId, imageId, thumbnailUrl } = imageData;

            if (!conversationId) {
                // Fallback to direct URL download
                return {
                    success: true,
                    downloadUrl: enhanceImageUrl(thumbnailUrl)
                };
            }

            // Build the request for batchexecute
            const reqId = Math.floor(Math.random() * 10000000);
            const url = `https://gemini.google.com/u/1/_/BardChatUi/data/batchexecute?rpcids=c8o8Fe&source-path=%2Fu%2F1%2Fapp%2F${conversationId}&hl=en&_reqid=${reqId}&rt=c`;

            // Make the API request
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
                    'X-Same-Domain': '1'
                },
                body: `at=${encodeURIComponent(atToken)}`,
                credentials: 'include'
            });

            if (response.ok) {
                const text = await response.text();

                // Try to find high-res image URL in response
                const urlMatches = text.match(/https:\/\/lh[3-6]\.googleusercontent\.com\/[^"'\s]+/gi);
                if (urlMatches && urlMatches.length > 0) {
                    // Get the highest resolution version
                    const highResUrl = enhanceImageUrl(urlMatches[0]);
                    return { success: true, downloadUrl: highResUrl };
                }
            }

            // Fallback to enhanced thumbnail
            return {
                success: true,
                downloadUrl: enhanceImageUrl(thumbnailUrl)
            };
        } catch (error) {
            console.error('Download API error:', error);
            return {
                success: false,
                error: error.message,
                downloadUrl: enhanceImageUrl(imageData.thumbnailUrl)
            };
        }
    }

    // Enhance image URL to get highest resolution
    function enhanceImageUrl(url) {
        if (!url) return url;

        if (url.includes('googleusercontent.com')) {
            // Remove size restrictions
            let enhanced = url
                .replace(/=w\d+/, '')
                .replace(/=h\d+/, '')
                .replace(/=s\d+/, '')
                .replace(/-w\d+/, '')
                .replace(/-h\d+/, '')
                .replace(/-s\d+/, '')
                .replace(/=c/, '');

            // Add s0 for original size if no size param
            if (!enhanced.includes('=s0') && !enhanced.includes('=w0')) {
                if (enhanced.includes('?')) {
                    enhanced = enhanced.replace('?', '=s0?');
                } else {
                    enhanced += '=s0';
                }
            }

            return enhanced;
        }

        return url;
    }

    // Find and click download buttons automatically
    function findDownloadButton() {
        // Look for download button in the page
        const buttons = document.querySelectorAll('button, [role="button"]');
        for (const btn of buttons) {
            const text = btn.textContent.toLowerCase();
            const ariaLabel = (btn.getAttribute('aria-label') || '').toLowerCase();

            if (text.includes('download') || ariaLabel.includes('download') ||
                text.includes('下载') || ariaLabel.includes('下载')) {
                return btn;
            }
        }
        return null;
    }

    console.log('Gemini Image Downloader content script loaded');
})();
