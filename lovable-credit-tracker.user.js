// ==UserScript==
// @name         Lovable Credit Tracker
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Track credit usage and display available credits on Lovable.dev 
// @author       Lennart H.
// @match        https://lovable.dev/*
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    let taskRunning = false;
    let creditCache = {}; 
    let availableCredits = null;
    let creditTooltip = '';
    let creditDisplayProcessed = false;

    // Simple event emitter 
    function createEventEmitter() {
        const events = new Map();
        return {
            on: (event, callback) => {
                if (!events.has(event)) events.set(event, []);
                events.get(event).push(callback);
            },
            emit: (event, data) => {
                if (events.has(event)) {
                    events.get(event).forEach(callback => callback(data));
                }
            }
        };
    }

    const events = createEventEmitter();

    // Element observer function
    function observeElement(selector, callback) {
        // Process existing elements
        document.querySelectorAll(selector).forEach(callback);
        
        // Watch for new elements
        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (node.nodeType === 1) { // Element node
                        if (node.matches && node.matches(selector)) {
                            callback(node);
                        }
                        // Check child elements
                        node.querySelectorAll && node.querySelectorAll(selector).forEach(callback);
                    }
                }
            }
        });
        
        observer.observe(document.documentElement, { childList: true, subtree: true });
        return observer;
    }

    // Clean up old credit cache (memory management)
    function cleanupOldCreditCache() {
        const allMessages = document.querySelectorAll('[data-message-id^="aimsg_"]');
        const currentMessageIds = Array.from(allMessages).map(msg => msg.getAttribute('data-message-id'));
        const cachedIds = Object.keys(creditCache);
        
        cachedIds.forEach(id => {
            if (!currentMessageIds.includes(id)) {
                delete creditCache[id];
            }
        });
        
        console.log(`Cleaned up old credit cache entries`);
    }

    // Debounce function to prevent rapid-fire executions
    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }

    // Utility function to simulate clicks
    function simulateClick(element) {
        const rect = element.getBoundingClientRect();
        const centerX = Math.floor(rect.left + rect.width / 2);
        const centerY = Math.floor(rect.top + rect.height / 2);
        
        const eventConfig = {
            bubbles: true,
            cancelable: true,
            clientX: centerX,
            clientY: centerY,
            screenX: centerX,
            screenY: centerY,
            view: window
        };

        element.dispatchEvent(new PointerEvent('pointerdown', {...eventConfig, pointerId: 1, pointerType: 'mouse'}));
        element.dispatchEvent(new MouseEvent('mousedown', eventConfig));
        element.dispatchEvent(new PointerEvent('pointerup', {...eventConfig, pointerId: 1, pointerType: 'mouse'}));
        element.dispatchEvent(new MouseEvent('mouseup', eventConfig));
        element.dispatchEvent(new MouseEvent('click', eventConfig));
    }

    // Function to find text using regex
    function findTextMatch(regex, selector) {
        const elements = document.querySelectorAll(selector);
        for (const element of elements) {
            const text = (element.textContent || '').trim().toLowerCase();
            const match = text.match(regex);
            if (match) {
                return { match, element };
            }
        }
        return { match: null, element: null };
    }

    // Function to add temporary styles to hide popovers
    function addTempStyles() {
        const style = document.createElement('style');
        style.textContent = `
            [data-radix-popper-content-wrapper] {
                pointer-events: none !important;
                display: none !important;
                z-index: -9999999999 !important;
                animation: none !important;
            }
        `;
        document.head.appendChild(style);
        return () => document.head.removeChild(style);
    }

    // Extract credit usage from message 
    async function extractCreditUsage(messageElement) {
        const messageId = messageElement.getAttribute('data-message-id');
        if (!messageId) return 0;

        // Smart caching like 
        if (creditCache[messageId] !== undefined) {
            console.log(`Using cached credit data for message ${messageId}: ${creditCache[messageId]}`);
            return creditCache[messageId];
        }

        const removeStyles = addTempStyles();
        const moreButton = messageElement.querySelector('button[aria-label="More options"]');
        
        if (!moreButton) {
            removeStyles();
            console.log(`No dropdown found for message ${messageId}`);
            return 0;
        }

        try {
            // Click to open dropdown 
            simulateClick(moreButton);
            await new Promise(resolve => setTimeout(resolve, 100)); 

            const { match } = findTextMatch(
                /credits used(\s)*(\d+\.?\d*)/i,
                '[data-radix-popper-content-wrapper] [role="menuitem"]'
            );

            // Click to close dropdown
            simulateClick(moreButton);
            await new Promise(resolve => setTimeout(resolve, 100));
            
            removeStyles();

            if (match && match[2]) {
                const credits = Number(match[2]); // Use Number() 
                creditCache[messageId] = credits; // Cache the result
                console.log(`Extracted and cached ${credits} credits for message ${messageId}`);
                return credits;
            }
        } catch (error) {
            removeStyles();
            console.error(`Error extracting credits for message ${messageId}:`, error);
        }

        creditCache[messageId] = 0; // Cache zero result to avoid retry
        return 0;
    }

    // Function to extract available credits from dropdown
    async function extractAvailableCredits() {
        // Find the dropdown button (project name with chevron)
        const dropdownButtons = document.querySelectorAll('button[aria-haspopup="menu"]');
        let dropdownButton = null;
        
        for (const btn of dropdownButtons) {
            if (btn.querySelector('.truncate') || btn.textContent.includes('collab-') || btn.querySelector('svg')) {
                dropdownButton = btn;
                break;
            }
        }
        
        if (!dropdownButton) {
            dropdownButton = document.querySelector('button[type="button"][aria-haspopup="menu"]');
        }
        
        if (!dropdownButton) {
            console.log('Dropdown button not found');
            return { credits: null, tooltip: '' };
        }

        const removeStyles = addTempStyles();
        
        try {
            // Click to open dropdown
            simulateClick(dropdownButton);
            await new Promise(resolve => setTimeout(resolve, 200));

            // Look for credit information in the dropdown
            const { match } = findTextMatch(
                /(\d+\.?\d*)\s*left/i,
                '[role="menu"] p, [data-radix-menu-content] p'
            );

            let tooltip = '';
            
            // Try to extract additional credit information from the dropdown
            const creditElements = document.querySelectorAll('[role="menu"] p, [data-radix-menu-content] p');
            let creditBreakdown = [];
            
            creditElements.forEach(el => {
                const text = el.textContent.trim();
                if (text.includes('Daily credits') || text.includes('Bonus credits') || 
                    text.includes('credits used') || text.includes('left')) {
                    creditBreakdown.push(text);
                }
            });
            
            // Also look for the credit progress section
            const progressElements = document.querySelectorAll('[role="menu"] div[style*="width"], [data-radix-menu-content] div[style*="width"]');
            if (progressElements.length > 0) {
                creditBreakdown.push('Visual progress bar available');
            }
            
            if (creditBreakdown.length > 0) {
                tooltip = creditBreakdown.join(' | ');
            }

            // Click again to close dropdown
            simulateClick(dropdownButton);
            await new Promise(resolve => setTimeout(resolve, 100));
            
            removeStyles();

            if (match && match[1]) {
                const credits = parseFloat(match[1]);
                console.log(`Available credits: ${credits}, Tooltip: ${tooltip}`);
                return { credits, tooltip };
            }

        } catch (error) {
            removeStyles();
            console.error('Error extracting available credits:', error);
        }

        return { credits: null, tooltip: '' };
    }


    // Display credit usage on latest message (Chrome plugin style)
    async function displayLatestMessageCredit() {
        const allMessages = document.querySelectorAll('[data-message-id^="aimsg_"]');
        if (allMessages.length === 0) return;
        
        // Get latest message like Chrome plugin: const n=e[e.length-1]
        const latestMessage = allMessages[allMessages.length - 1];
        const messageId = latestMessage.getAttribute('data-message-id');
        
        if (!messageId) return;
        
        console.log(`Processing latest message for credits: ${messageId}`);
        
        // Chrome plugin style: cache check FIRST, extract only if needed
        let credits = creditCache[messageId];
        if (credits === undefined) {
            console.log(`Cache miss for ${messageId}, extracting credits...`);
            credits = await extractCreditUsage(latestMessage);
            // Cache immediately like Chrome plugin
            creditCache[messageId] = credits;
            // Emit credits deducted event like Chrome plugin (only on first extraction)
            if (credits > 0) {
                events.emit('credits.deducted', credits);
            }
        } else {
            console.log(`Using cached credits for ${messageId}: ${credits}`);
        }
        
        // Only create display if we have credits and no existing display
        if (credits > 0) {
            const moreButton = latestMessage.querySelector('button[aria-label="More options"]');
            if (moreButton && !latestMessage.querySelector('[data-credit-tracker="usage"]')) {
                const creditDisplay = document.createElement('div');
                creditDisplay.className = 'text-muted-foreground'; 
                creditDisplay.setAttribute('data-credit-tracker', 'usage');
                creditDisplay.setAttribute('data-message-id', messageId);
                creditDisplay.textContent = `${credits} credits used`; 
                creditDisplay.style.cssText = 'color: #6b7280; font-size: 0.75rem; margin-top: 0.25rem;';
                
                moreButton.parentNode.insertBefore(creditDisplay, moreButton.nextSibling);
                console.log(`✅ Added credit display to latest message ${messageId}: ${credits} credits`);
            }
        }
    }

    // Function to clean up all existing credit displays
    function cleanupCreditDisplays() {
        const existingDisplays = document.querySelectorAll('.credit-balance-display, [data-credit-tracker="balance"]');
        existingDisplays.forEach(display => display.remove());
        creditDisplayProcessed = false;
    }

    // Function to display available credits next to dropdown (with aggressive duplicate prevention)
    async function displayCreditBalance() {
        // Aggressive cleanup first
        cleanupCreditDisplays();
        
        // Check if already processing
        if (creditDisplayProcessed) {
            console.log('Credit balance display already processing, skipping');
            return;
        }
        
        creditDisplayProcessed = true;

        // Find the dropdown button to place credit display next to
        const dropdownButtons = document.querySelectorAll('button[aria-haspopup="menu"]');
        let dropdownButton = null;
        
        for (const btn of dropdownButtons) {
            if (btn.querySelector('.truncate') || btn.textContent.includes('collab-') || btn.querySelector('svg')) {
                dropdownButton = btn;
                break;
            }
        }
        
        if (!dropdownButton) {
            dropdownButton = document.querySelector('button[type="button"][aria-haspopup="menu"]');
        }
        
        if (!dropdownButton) {
            console.log('Dropdown button not found for credit display');
            return;
        }

        // Extract current credits and tooltip
        const { credits, tooltip } = await extractAvailableCredits();
        
        if (credits !== null) {
            // Create credit display element with unique identifier
            const creditDisplay = document.createElement('div');
            creditDisplay.className = 'credit-balance-display';
            creditDisplay.setAttribute('data-credit-tracker', 'balance');
            creditDisplay.setAttribute('data-credit-id', 'main-balance-' + Date.now());
            creditDisplay.textContent = `${credits} credits`;
            creditDisplay.style.cssText = `
                color: #6b7280;
                font-size: 0.75rem;
                margin-left: 0.5rem;
                white-space: nowrap;
                opacity: 0.8;
                cursor: help;
            `;

            // Apply tooltip if available
            if (tooltip) {
                creditDisplay.title = tooltip;
            }

            // Insert next to dropdown button
            const buttonParent = dropdownButton.parentElement;
            if (buttonParent) {
                buttonParent.style.display = 'flex';
                buttonParent.style.alignItems = 'center';
                buttonParent.appendChild(creditDisplay);
                console.log(`Credit display added: ${credits} credits`);
            }
        }
        
        creditDisplayProcessed = true; // Mark as completed
    }

    // Function to update credit display
    async function updateCreditDisplay() {
        console.log('Updating credit display...');
        cleanupCreditDisplays();
        await displayCreditBalance();
    }

    // Task completion monitoring 
    function watchForTaskCompletion(stopButtonElement) {
        console.log('Task started - monitoring for completion');
        taskRunning = true;
        
        // Monitor if stop button is still in DOM
        const checkInterval = setInterval(() => {
            if (document.body.contains(stopButtonElement)) {
                console.log('Task running...');
            } else {
                // Task finished
                clearInterval(checkInterval);
                taskRunning = false;
                console.log('Task finished');
                
                // Emit task finished event 
                events.emit('tasks.finished');
                
                // Update credit balance
                setTimeout(() => {
                    updateCreditDisplay();
                }, 2000);
            }
        }, 1000);
    }

    // Set up task completion listener 
    function setupTaskWatcher() {
        // Watch for stop button appearing 
        observeElement('#chat-input button path[d^="M240-300v-360q0-24.75"]', (element) => {
            if (!taskRunning) {
                watchForTaskCompletion(element.closest('button'));
            }
        });
    }

    // Set up event listener for task completion 
    events.on('tasks.finished', () => {
        console.log('Task finished event received');
        // Process latest message for credit display (
        setTimeout(() => {
            displayLatestMessageCredit();
        }, 1000);
    });

    // Simplified initialization 
    function initialize() {
        console.log('Lovable Credit Tracker: Initializing');
        
        // Set up task completion monitoring
        setupTaskWatcher();
        
        // Set up credit balance display monitoring with single observer
        let balanceDisplayTimeout = null;
        observeElement('button[aria-haspopup="menu"]', () => {
            if (balanceDisplayTimeout) {
                clearTimeout(balanceDisplayTimeout);
            }
            balanceDisplayTimeout = setTimeout(() => {
                if (!document.querySelector('.credit-balance-display')) {
                    displayCreditBalance();
                }
            }, 1000);
        });
        
        // Set up periodic credit refresh
        startPeriodicRefresh();
        
        // Initial credit balance display
        setTimeout(displayCreditBalance, 2000);
        
        console.log('Lovable Credit Tracker: Initialization complete');
    }

    // Set up periodic credit refresh (every 5 minutes)
    function startPeriodicRefresh() {
        setInterval(() => {
            console.log('Periodic credit refresh...');
            updateCreditDisplay();
        }, 5 * 60 * 1000); // 5 minutes
    }

    // Initialize the script 
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize);
    } else {
        initialize();
    }

})();