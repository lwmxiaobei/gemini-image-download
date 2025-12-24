// State
let foundImages = [];
let currentTab = null;

// DOM Elements
const scanBtn = document.getElementById('scanBtn');
const downloadBtn = document.getElementById('downloadBtn');
const statusCard = document.getElementById('statusCard');
const statusIcon = document.getElementById('statusIcon');
const statusMessage = document.getElementById('statusMessage');
const imageCount = document.getElementById('imageCount');
const progressContainer = document.getElementById('progressContainer');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const imageList = document.getElementById('imageList');
const imageGrid = document.getElementById('imageGrid');

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tab;

    // Check if on Gemini page
    if (!tab.url.includes('gemini.google.com')) {
        updateStatus('error', '请打开 Gemini 页面', '当前页面不是 Gemini');
        scanBtn.disabled = true;
        return;
    }

    // Detect page type
    const isMyStuffPage = tab.url.includes('/mystuff');
    const sessionMatch = tab.url.match(/\/app\/([a-z0-9]+)$/i);
    const isSessionPage = sessionMatch !== null;

    if (isSessionPage) {
        const sessionId = sessionMatch[1];
        updateStatus('ready', '已进入会话页面', `Session: ${sessionId.substring(0, 8)}...`);
    } else if (isMyStuffPage) {
        updateStatus('ready', '准备就绪', '点击"扫描图片"开始');
    } else {
        updateStatus('ready', '准备就绪', '点击"扫描图片"开始');
    }
});

// Event Listeners
scanBtn.addEventListener('click', scanImages);
downloadBtn.addEventListener('click', downloadAllImages);

// Functions
async function scanImages() {
    try {
        scanBtn.disabled = true;
        updateStatus('scanning', '正在扫描...', '请稍候');
        statusCard.classList.add('scanning');

        // Inject and execute content script to find images
        const results = await chrome.scripting.executeScript({
            target: { tabId: currentTab.id },
            function: findAllGeminiImages
        });

        foundImages = results[0].result || [];

        if (foundImages.length > 0) {
            updateStatus('success', '扫描完成', `发现 ${foundImages.length} 张图片`);
            statusCard.classList.remove('scanning');
            statusCard.classList.add('success');
            downloadBtn.disabled = false;
            displayImagePreviews();
        } else {
            updateStatus('error', '未发现图片', '请确保页面上有可下载的图片');
            statusCard.classList.remove('scanning');
            statusCard.classList.add('error');
        }
    } catch (error) {
        console.error('Scan error:', error);
        updateStatus('error', '扫描失败', error.message);
        statusCard.classList.remove('scanning');
        statusCard.classList.add('error');
    } finally {
        scanBtn.disabled = false;
    }
}

// This function runs in the context of the page to find all image cards
function findAllGeminiImages() {
    const images = [];
    const seen = new Set();

    console.log('Scanning for Gemini images...');
    console.log('Current URL:', window.location.href);

    // Detect page type
    const isMyStuffPage = window.location.pathname.includes('/mystuff');
    const isSessionPage = /\/app\/[a-z0-9]+$/i.test(window.location.pathname);

    if (isSessionPage) {
        console.log('Detected Session page, scanning for conversation images...');

        // Try to find content container (bard-sidenav-content or mat-sidenav-content for small screens)
        let contentContainer = document.querySelector('bard-sidenav-content');

        if (!contentContainer) {
            // On small screens, images may be inside mat-sidenav-content instead
            console.log('bard-sidenav-content not found, trying mat-sidenav-content...');
            contentContainer = document.querySelector('mat-sidenav-content');
        }

        if (!contentContainer) {
            console.log('ERROR: No sidenav-content container found on this page');
            // Try scanning the whole page as fallback
            console.log('Falling back to scanning entire page...');
            document.querySelectorAll('img').forEach((img, index) => {
                const src = img.src;
                if (!src) return;
                if (!src.includes('googleusercontent.com')) return;
                const excludePatterns = ['avatar', 'profile', 'icon', 'logo', 'favicon', '/a/'];
                if (excludePatterns.some(p => src.toLowerCase().includes(p.toLowerCase()))) return;
                if (seen.has(src)) return;
                seen.add(src);
                images.push({
                    index: images.length,
                    thumbnailUrl: src,
                    alt: img.alt || 'Gemini Generated Image',
                    cardIndex: images.length,
                    isSessionImage: true
                });
            });
            console.log('Fallback found', images.length, 'images');
            return images;
        }

        console.log('Found bard-sidenav-content, scanning images...');

        contentContainer.querySelectorAll('img').forEach((img, index) => {
            const src = img.src;
            if (!src) return;

            // Filter for googleusercontent images (AI generated)
            if (!src.includes('googleusercontent.com')) return;

            // Exclude avatars, profiles, icons
            const excludePatterns = ['avatar', 'profile', 'icon', 'logo', 'favicon', '/a/'];
            if (excludePatterns.some(p => src.toLowerCase().includes(p.toLowerCase()))) return;

            if (seen.has(src)) return;
            seen.add(src);

            images.push({
                index: images.length,
                thumbnailUrl: src,
                alt: img.alt || 'Gemini Generated Image',
                cardIndex: images.length,
                isSessionImage: true
            });
        });
    } else {
        // My Stuff page or other pages - use original method
        console.log('Scanning library cards...');

        const libraryCards = document.querySelectorAll('.library-item-card, [role="button"][aria-label*="Preview"]');
        console.log(`Found ${libraryCards.length} library cards`);

        libraryCards.forEach((card, index) => {
            const img = card.querySelector('img');
            if (!img) return;

            const src = img.src;
            if (!src || !src.includes('googleusercontent.com')) return;
            if (seen.has(src)) return;
            seen.add(src);

            images.push({
                index,
                thumbnailUrl: src,
                alt: img.alt || card.getAttribute('aria-label') || 'Gemini Image',
                cardSelector: `.library-item-card:nth-child(${index + 1})`,
                cardIndex: index
            });
        });

        // Fallback if no library cards found
        if (images.length === 0) {
            console.log('No library cards found, trying to find images directly...');
            document.querySelectorAll('img').forEach((img, index) => {
                const src = img.src;
                if (!src || !src.includes('googleusercontent.com')) return;
                if (src.includes('avatar') || src.includes('profile') || src.includes('/a/')) return;
                if (seen.has(src)) return;
                seen.add(src);

                images.push({
                    index,
                    thumbnailUrl: src,
                    alt: img.alt || 'Gemini Image',
                    cardIndex: index
                });
            });
        }
    }

    console.log(`Found ${images.length} images:`, images);
    return images;
}

function displayImagePreviews() {
    imageList.style.display = 'block';
    imageGrid.innerHTML = '';

    const selectedCount = document.getElementById('selectedCount');
    const selectAllBtn = document.getElementById('selectAllBtn');
    const deselectAllBtn = document.getElementById('deselectAllBtn');

    // Update selected count
    function updateSelectedCount() {
        const selected = imageGrid.querySelectorAll('.image-thumb.selected').length;
        selectedCount.textContent = `(${selected}/${foundImages.length})`;
    }

    // Select all handler
    selectAllBtn.addEventListener('click', () => {
        imageGrid.querySelectorAll('.image-thumb').forEach(thumb => {
            thumb.classList.add('selected');
        });
        updateSelectedCount();
    });

    // Deselect all handler
    deselectAllBtn.addEventListener('click', () => {
        imageGrid.querySelectorAll('.image-thumb').forEach(thumb => {
            thumb.classList.remove('selected');
        });
        updateSelectedCount();
    });

    // Show numbered placeholders (server blocks cross-site image loading)
    foundImages.forEach((img, index) => {
        const thumb = document.createElement('div');
        thumb.className = 'image-thumb selected';
        thumb.dataset.index = index;

        thumb.innerHTML = `
            <div class="image-placeholder">
                <span class="image-number">${index + 1}</span>
            </div>
            <div class="check-overlay">✓</div>
        `;

        thumb.addEventListener('click', () => {
            thumb.classList.toggle('selected');
            updateSelectedCount();
        });
        imageGrid.appendChild(thumb);
    });

    updateSelectedCount();
}

async function downloadAllImages() {
    if (foundImages.length === 0) return;

    downloadBtn.disabled = true;
    scanBtn.disabled = true;
    progressContainer.style.display = 'block';

    let downloaded = 0;
    let failed = 0;

    // Get selected images
    const thumbs = imageGrid.querySelectorAll('.image-thumb');
    const selectedImages = foundImages.filter((_, idx) =>
        thumbs[idx] && thumbs[idx].classList.contains('selected')
    );

    const imagesToDownload = selectedImages.length > 0 ? selectedImages : foundImages;

    for (let i = 0; i < imagesToDownload.length; i++) {
        const img = imagesToDownload[i];
        const progress = Math.round(((i + 1) / imagesToDownload.length) * 100);

        statusMessage.textContent = `下载中 ${i + 1}/${imagesToDownload.length}`;
        updateProgress(progress);

        try {
            // Navigate to the image detail page and click download button
            const success = await downloadSingleImage(img);
            if (success) {
                downloaded++;
            } else {
                failed++;
            }
        } catch (error) {
            console.error(`Failed to download image ${i + 1}:`, error);
            failed++;
        }

        // Wait between downloads to ensure each download completes
        // Session images need more time for hover->toolbar->click sequence
        const waitTime = img.isSessionImage ? 2500 : 2000;
        await new Promise(r => setTimeout(r, waitTime));
    }

    // Complete
    updateProgress(100);
    statusMessage.textContent = '下载完成';
    imageCount.textContent = `成功 ${downloaded} 张${failed > 0 ? `, 失败 ${failed} 张` : ''}`;
    downloadBtn.disabled = false;
    scanBtn.disabled = false;
}

async function downloadSingleImage(imageData) {
    const { cardIndex, thumbnailUrl, isSessionImage } = imageData;

    // For session images, download directly using enhanced URL
    if (isSessionImage) {
        return await downloadSessionImage(imageData);
    }

    // For My Stuff page images, use the original card-clicking approach
    // Step 1: Click the card to open the detail view
    await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        function: clickLibraryCard,
        args: [cardIndex, thumbnailUrl]
    });

    // Wait for detail page/modal to open
    await new Promise(r => setTimeout(r, 2000));

    // Step 2: Click the download button
    const results = await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        function: clickDownloadButton
    });

    // Step 3: Go back to mystuff page if needed
    await new Promise(r => setTimeout(r, 1000));

    // Try to close the detail view or go back
    await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        function: goBackToList
    });

    await new Promise(r => setTimeout(r, 500));

    return results[0].result;
}

// Download session image by hovering and clicking the download button directly
async function downloadSessionImage(imageData) {
    const { thumbnailUrl, index } = imageData;

    try {
        // Directly hover over the image and click its download button
        const results = await chrome.scripting.executeScript({
            target: { tabId: currentTab.id },
            function: hoverAndClickDownload,
            args: [thumbnailUrl, index]
        });

        return results[0].result;
    } catch (error) {
        console.error('Session image download error:', error);
        return false;
    }
}

// Hover over the image to show toolbar, then click the download button
function hoverAndClickDownload(thumbnailUrl, index) {
    return new Promise((resolve) => {
        console.log(`Processing session image ${index + 1}, URL: ${thumbnailUrl.substring(0, 50)}...`);

        // Try bard-sidenav-content first, then mat-sidenav-content for small screens
        let contentContainer = document.querySelector('bard-sidenav-content');
        if (!contentContainer) {
            contentContainer = document.querySelector('mat-sidenav-content');
        }
        if (!contentContainer) {
            console.log('No sidenav-content container found');
            resolve(false);
            return;
        }
        console.log('Using container:', contentContainer.tagName);

        // First, dispatch mouseleave on all images to clear any previous hover state
        const allContentImages = contentContainer.querySelectorAll('img');
        allContentImages.forEach(img => {
            const leaveEvent = new MouseEvent('mouseleave', {
                bubbles: true,
                cancelable: true,
                view: window
            });
            img.dispatchEvent(leaveEvent);
            if (img.parentElement) {
                img.parentElement.dispatchEvent(leaveEvent);
            }
        });

        // Find the target image
        let targetImg = null;
        const images = contentContainer.querySelectorAll('img');

        for (const img of images) {
            if (img.src === thumbnailUrl || img.src.includes(thumbnailUrl.split('=')[0])) {
                targetImg = img;
                break;
            }
        }

        // Fallback: find by index
        if (!targetImg) {
            const allImages = Array.from(contentContainer.querySelectorAll('img')).filter(img => {
                const src = img.src;
                if (!src || !src.includes('googleusercontent.com')) return false;
                const excludePatterns = ['avatar', 'profile', 'icon', 'logo', 'favicon', '/a/'];
                return !excludePatterns.some(p => src.toLowerCase().includes(p.toLowerCase()));
            });
            targetImg = allImages[index];
        }

        if (!targetImg) {
            console.log('Could not find target image at index', index);
            resolve(false);
            return;
        }

        console.log('Found target image, scrolling into view...');

        // Scroll image into view
        targetImg.scrollIntoView({ behavior: 'instant', block: 'center' });

        // Wait a bit after scrolling
        setTimeout(() => {
            // Find the image container (parent element that contains the toolbar)
            // Go up multiple levels to find the container with the toolbar
            let imageContainer = targetImg.closest('[class*="image-wrapper"]') ||
                targetImg.closest('[class*="image-container"]') ||
                targetImg.closest('[class*="image"]') ||
                targetImg.closest('[class*="generated"]') ||
                targetImg.closest('[class*="response"]');

            // If still not found, traverse up manually
            if (!imageContainer) {
                let parent = targetImg.parentElement;
                for (let i = 0; i < 5 && parent; i++) {
                    imageContainer = parent;
                    parent = parent.parentElement;
                }
            }

            console.log('Image container:', imageContainer?.className || 'direct parent');

            // Dispatch hover events to show the toolbar
            const hoverEvents = ['mouseenter', 'mouseover', 'mousemove'];
            hoverEvents.forEach(eventType => {
                const event = new MouseEvent(eventType, {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: targetImg.getBoundingClientRect().left + 50,
                    clientY: targetImg.getBoundingClientRect().top + 50
                });
                targetImg.dispatchEvent(event);
                if (imageContainer) {
                    imageContainer.dispatchEvent(event);
                }
            });

            // Wait longer for toolbar to appear
            setTimeout(() => {
                // Look for download button near this image
                let downloadBtn = null;
                const imgRect = targetImg.getBoundingClientRect();
                console.log('Image position:', imgRect.top, imgRect.left);

                // Method 1: Find within image container
                if (imageContainer) {
                    const downloadIcon = imageContainer.querySelector('mat-icon[fonticon="download"]');
                    if (downloadIcon) {
                        downloadBtn = downloadIcon.closest('button') || downloadIcon.parentElement;
                        console.log('Found download button in container');
                    }

                    if (!downloadBtn) {
                        const iconByName = imageContainer.querySelector('mat-icon[data-mat-icon-name="download"]');
                        if (iconByName) {
                            downloadBtn = iconByName.closest('button') || iconByName.parentElement;
                            console.log('Found download button by icon name');
                        }
                    }
                }

                // Method 2: Find the closest visible download button to this image
                if (!downloadBtn) {
                    const allDownloadIcons = contentContainer.querySelectorAll('mat-icon[fonticon="download"]');
                    console.log('Total download icons found:', allDownloadIcons.length);

                    // Find the closest download button to the target image
                    let minDistance = Infinity;

                    allDownloadIcons.forEach((icon, idx) => {
                        const iconRect = icon.getBoundingClientRect();
                        // Only consider visible icons (non-zero size and on screen)
                        if (iconRect.width === 0 || iconRect.height === 0) return;
                        if (iconRect.top < 0 || iconRect.top > window.innerHeight) return;

                        const distance = Math.abs(iconRect.top - imgRect.top) + Math.abs(iconRect.left - imgRect.left);
                        console.log(`Icon ${idx} distance: ${distance}, visible: true`);

                        // The download button should be relatively close to the image
                        if (distance < minDistance && distance < 500) {
                            minDistance = distance;
                            downloadBtn = icon.closest('button') || icon.parentElement;
                        }
                    });
                }

                // Method 3: Try to find by traversing from the image
                if (!downloadBtn) {
                    let searchNode = targetImg.parentElement;
                    for (let i = 0; i < 8 && searchNode && !downloadBtn; i++) {
                        const icon = searchNode.querySelector('mat-icon[fonticon="download"]');
                        if (icon) {
                            downloadBtn = icon.closest('button') || icon.parentElement;
                            console.log('Found download button by traversing, level:', i);
                        }
                        searchNode = searchNode.parentElement;
                    }
                }

                if (downloadBtn) {
                    // Check if the button is disabled, wait for it to become enabled
                    const waitForEnabled = () => {
                        return new Promise((resolveWait) => {
                            const checkInterval = setInterval(() => {
                                // Check if button is enabled (not disabled)
                                const isDisabled = downloadBtn.disabled ||
                                    downloadBtn.classList.contains('mat-button-disabled') ||
                                    downloadBtn.getAttribute('aria-disabled') === 'true' ||
                                    downloadBtn.hasAttribute('disabled');

                                if (!isDisabled) {
                                    clearInterval(checkInterval);
                                    resolveWait(true);
                                }
                            }, 200);

                            // Timeout after 10 seconds
                            setTimeout(() => {
                                clearInterval(checkInterval);
                                console.log('Timeout waiting for button to be enabled');
                                resolveWait(true); // Still proceed
                            }, 10000);
                        });
                    };

                    // Wait for button to be enabled first
                    waitForEnabled().then(() => {
                        console.log('Clicking download button for image', index + 1);
                        downloadBtn.click();

                        // Wait for download to complete by checking when buttons become enabled again
                        const waitForDownloadComplete = () => {
                            return new Promise((resolveDownload) => {
                                let phase = 'waiting_for_disabled'; // First wait for buttons to become disabled
                                let checkCount = 0;
                                const maxChecks = 120; // Max 60 seconds (120 * 500ms)

                                const checkInterval = setInterval(() => {
                                    checkCount++;

                                    // Find any download button in the container
                                    const allDownloadIcons = contentContainer.querySelectorAll('mat-icon[fonticon="download"]');
                                    if (allDownloadIcons.length === 0) {
                                        clearInterval(checkInterval);
                                        resolveDownload(true);
                                        return;
                                    }

                                    // Check if ANY button is disabled
                                    let anyButtonDisabled = false;
                                    let anyButtonEnabled = false;

                                    allDownloadIcons.forEach(icon => {
                                        const btn = icon.closest('button') || icon.parentElement;
                                        if (!btn) return;

                                        const isDisabled = btn.disabled ||
                                            btn.classList.contains('mat-button-disabled') ||
                                            btn.getAttribute('aria-disabled') === 'true' ||
                                            btn.hasAttribute('disabled') ||
                                            btn.classList.contains('cdk-focused') === false && btn.style.pointerEvents === 'none';

                                        if (isDisabled) {
                                            anyButtonDisabled = true;
                                        } else {
                                            anyButtonEnabled = true;
                                        }
                                    });

                                    console.log(`Check ${checkCount}: phase=${phase}, anyDisabled=${anyButtonDisabled}, anyEnabled=${anyButtonEnabled}`);

                                    if (phase === 'waiting_for_disabled') {
                                        // First, wait for buttons to become disabled (download started)
                                        if (anyButtonDisabled) {
                                            console.log('Download started - buttons are now disabled');
                                            phase = 'waiting_for_enabled';
                                        } else if (checkCount >= 10) {
                                            // If buttons don't become disabled after 5 seconds, maybe download started immediately
                                            console.log('Buttons never became disabled, assuming download started');
                                            phase = 'waiting_for_enabled';
                                        }
                                    } else if (phase === 'waiting_for_enabled') {
                                        // Then, wait for ALL buttons to become enabled again (download complete)
                                        if (!anyButtonDisabled && anyButtonEnabled) {
                                            clearInterval(checkInterval);
                                            console.log('Download complete - all buttons are enabled again');
                                            // Add extra delay to ensure download is fully complete
                                            setTimeout(() => resolveDownload(true), 500);
                                            return;
                                        }
                                    }

                                    if (checkCount >= maxChecks) {
                                        clearInterval(checkInterval);
                                        console.log('Timeout waiting for download to complete');
                                        resolveDownload(true);
                                    }
                                }, 500);
                            });
                        };

                        // Start checking immediately after clicking
                        waitForDownloadComplete().then(() => {
                            resolve(true);
                        });
                    });
                } else {
                    console.log('Download button not found for image', index + 1);
                    // Log DOM structure for debugging
                    console.log('Image parent structure:', targetImg.parentElement?.outerHTML?.substring(0, 200));
                    resolve(false);
                }
            }, 800); // Increased wait time for toolbar
        }, 300); // Wait after scroll
    });
}

// Click the library card by index or by finding the image with matching src
function clickLibraryCard(cardIndex, thumbnailUrl) {
    console.log(`Clicking card at index ${cardIndex}`);

    // Try to find by index first
    const cards = document.querySelectorAll('.library-item-card, [role="button"][aria-label*="Preview"]');

    if (cards[cardIndex]) {
        cards[cardIndex].click();
        console.log('Clicked card by index');
        return true;
    }

    // Fallback: find by image src
    const imgs = document.querySelectorAll('img');
    for (const img of imgs) {
        if (img.src === thumbnailUrl || img.src.includes(thumbnailUrl.split('=')[0])) {
            const card = img.closest('.library-item-card, [role="button"]');
            if (card) {
                card.click();
                console.log('Clicked card by image src');
                return true;
            }
        }
    }

    console.log('Could not find card to click');
    return false;
}

// Go back to the list view
function goBackToList() {
    // Try clicking a back button
    const backBtn = document.querySelector('[aria-label*="Back"], [aria-label*="返回"], button[aria-label*="close"], mat-icon[fonticon="arrow_back"]');
    if (backBtn) {
        const btn = backBtn.closest('button') || backBtn;
        btn.click();
        console.log('Clicked back button');
        return;
    }

    // Try pressing Escape
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }));
    console.log('Sent Escape key');
}

// Find and click the download button on the image detail page
function clickDownloadButton() {
    return new Promise((resolve) => {
        // Wait a bit for the page to fully render
        setTimeout(() => {
            try {
                // Find the download button by mat-icon with fonticon="download"
                const downloadIcon = document.querySelector('mat-icon[fonticon="download"]');

                if (downloadIcon) {
                    // Find the parent button element
                    let button = downloadIcon.closest('button') || downloadIcon.parentElement;

                    if (button) {
                        button.click();
                        console.log('Download button clicked');
                        resolve(true);
                        return;
                    }
                }

                // Alternative: find button with download icon by class
                const buttons = document.querySelectorAll('button');
                for (const btn of buttons) {
                    const icon = btn.querySelector('mat-icon');
                    if (icon && (icon.textContent.includes('download') ||
                        icon.getAttribute('fonticon') === 'download' ||
                        icon.getAttribute('data-mat-icon-name') === 'download')) {
                        btn.click();
                        console.log('Download button clicked (alternative method)');
                        resolve(true);
                        return;
                    }
                }

                // Try finding by aria-label
                const downloadBtn = document.querySelector('[aria-label*="download" i], [aria-label*="下载"]');
                if (downloadBtn) {
                    downloadBtn.click();
                    console.log('Download button clicked (aria-label method)');
                    resolve(true);
                    return;
                }

                console.log('Download button not found');
                resolve(false);
            } catch (e) {
                console.error('Error clicking download button:', e);
                resolve(false);
            }
        }, 500);
    });
}

function updateStatus(state, message, count) {
    statusCard.className = 'status-card';
    if (state !== 'ready') {
        statusCard.classList.add(state);
    }
    statusMessage.textContent = message;
    imageCount.textContent = count;

    if (state === 'success') {
        statusIcon.innerHTML = `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M22 11.08V12C21.9988 14.1564 21.3005 16.2547 20.0093 17.9818C18.7182 19.709 16.9033 20.9725 14.8354 21.5839C12.7674 22.1953 10.5573 22.1219 8.53447 21.3746C6.51168 20.6273 4.78465 19.2461 3.61096 17.4371C2.43727 15.628 1.87979 13.4881 2.02168 11.3363C2.16356 9.18455 2.99721 7.13631 4.39828 5.49706C5.79935 3.85781 7.69279 2.71537 9.79619 2.24013C11.8996 1.7649 14.1003 1.98232 16.07 2.85999" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M22 4L12 14.01L9 11.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        `;
    } else if (state === 'error') {
        statusIcon.innerHTML = `
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2"/>
                <path d="M15 9L9 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                <path d="M9 9L15 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
        `;
    }
}

function updateProgress(percent) {
    progressFill.style.width = `${percent}%`;
    progressText.textContent = `${percent}%`;
}
