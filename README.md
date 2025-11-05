# Lovable Credit Tracker

A Tampermonkey userscript that tracks credit usage and displays available credits on Lovable.dev.

## Features

- **Credit Balance Display**: Shows your available credits next to the project dropdown
- **Per-Message Credit Usage**: Displays credit cost for each AI response
- **Smart Caching**: Efficiently caches credit data to avoid redundant API calls
- **Task Completion Monitoring**: Automatically updates credit displays when tasks finish
- **Chrome Extension Architecture**: Based on the proven Qowlly extension architecture

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/) browser extension
2. Click [here](https://raw.githubusercontent.com/YOUR_USERNAME/lovable-credit-tracker/main/lovable-credit-tracker.user.js) to install the script (replace YOUR_USERNAME with actual username)
3. The script will automatically activate on https://lovable.dev/*

## How It Works

The script monitors task completion events and extracts credit usage information from dropdown menus. It uses an event-driven architecture similar to the Qowlly Chrome extension:

- **Event Emitter System**: Manages credit tracking events
- **MutationObserver**: Watches for DOM changes and new elements
- **Smart Caching**: Prevents redundant credit extraction calls
- **Task Monitoring**: Detects when AI tasks start and finish

## Credit Display

- **Available Credits**: Displayed next to the project dropdown (e.g., "92.6 credits")
- **Usage Per Message**: Shows below each AI response (e.g., "0.5 credits used")
- **Tooltip Information**: Hover over balance display for detailed breakdown

## Technical Details

- Uses click simulation to access dropdown menus
- Implements regex pattern matching for credit extraction
- Follows Chrome extension best practices for DOM manipulation
- Includes automatic cleanup and memory management

## Contributing

Feel free to submit issues and pull requests!

## License

MIT License