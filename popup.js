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

    updateStatus('ready', '准备就绪', '点击"扫描图片"开始');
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

    // Method 1: Find library-item-card elements (mystuff page structure)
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
            // Store a selector to find this card again
            cardSelector: `.library-item-card:nth-child(${index + 1})`,
            cardIndex: index
        });
    });

    // Method 2: If no library cards, find all googleusercontent images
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

        // Wait between downloads to allow page navigation
        await new Promise(r => setTimeout(r, 2000));
    }

    // Complete
    updateProgress(100);
    statusMessage.textContent = '下载完成';
    imageCount.textContent = `成功 ${downloaded} 张${failed > 0 ? `, 失败 ${failed} 张` : ''}`;
    downloadBtn.disabled = false;
    scanBtn.disabled = false;
}

async function downloadSingleImage(imageData) {
    const { cardIndex, thumbnailUrl } = imageData;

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
