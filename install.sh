#!/bin/sh
set -e

# dynpipe installation script for Linux & macOS

# Color output
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

printf "%b\n" "${BLUE}Installing dynpipe...${NC}"

# Detect OS
OS=$(uname -s | tr '[:upper:]' '[:lower:]')

# Detect Architecture
ARCH=$(uname -m)

if [ "$OS" = "linux" ]; then
    if [ "$ARCH" = "x86_64" ]; then
        TARGET="linux-x64"
    elif [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
        TARGET="linux-arm64"
    else
        printf "%b\n" "${RED}Error: Unsupported architecture $ARCH on Linux.${NC}"
        exit 1
    fi
elif [ "$OS" = "darwin" ]; then
    if [ "$ARCH" = "x86_64" ]; then
        TARGET="mac-intel"
    else
        printf "%b\n" "${RED}Error: Apple Silicon (Mac ARM) is not yet supported via this installer because it requires codesigning.${NC}"
        printf "%b\n" "Please compile it locally or check our website for updates."
        exit 1
    fi
else
    printf "%b\n" "${RED}Error: Unsupported OS $OS. This script only supports Linux and macOS (Intel).${NC}"
    exit 1
fi

DOWNLOAD_URL="https://dynpipe.com/downloads/$TARGET/dynpipe"
TMP_FILE="/tmp/dynpipe_download_$$"

printf "%b\n" "Detected OS: $OS, Architecture: $ARCH"
printf "%b\n" "Downloading dynpipe from $DOWNLOAD_URL ..."

if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$DOWNLOAD_URL" -o "$TMP_FILE"
elif command -v wget >/dev/null 2>&1; then
    wget -qO "$TMP_FILE" "$DOWNLOAD_URL"
else
    printf "%b\n" "${RED}Error: curl or wget is required to download dynpipe.${NC}"
    exit 1
fi

chmod +x "$TMP_FILE"

# Determine installation directory
INSTALL_DIR="/usr/local/bin"
INSTALLED=false

if [ "$(id -u)" = "0" ] || [ -w "$INSTALL_DIR" ]; then
    if mv "$TMP_FILE" "$INSTALL_DIR/dynpipe"; then
        printf "%b\n" "${GREEN}Successfully installed dynpipe to $INSTALL_DIR/dynpipe${NC}"
        INSTALLED=true
    else
        printf "%b\n" "${RED}Error: Failed to move dynpipe to $INSTALL_DIR.${NC}"
        rm -f "$TMP_FILE"
        exit 1
    fi
else
    printf "%b\n" "Requesting administrator privileges to install system-wide to $INSTALL_DIR..."
    if command -v sudo >/dev/null 2>&1 && sudo mkdir -p "$INSTALL_DIR" && sudo mv "$TMP_FILE" "$INSTALL_DIR/dynpipe"; then
        printf "%b\n" "${GREEN}Successfully installed dynpipe to $INSTALL_DIR/dynpipe${NC}"
        INSTALLED=true
    else
        printf "%b\n" "${BLUE}Sudo failed or not available. Falling back to ~/.local/bin...${NC}"
        INSTALL_DIR="$HOME/.local/bin"
        mkdir -p "$INSTALL_DIR"
        
        if mv "$TMP_FILE" "$INSTALL_DIR/dynpipe"; then
            printf "%b\n" "${GREEN}Successfully installed dynpipe to $INSTALL_DIR/dynpipe${NC}"
            INSTALLED=true
        else
            printf "%b\n" "${RED}Error: Failed to install dynpipe.${NC}"
            rm -f "$TMP_FILE"
            exit 1
        fi
    fi
fi

if [ "$INSTALLED" = "true" ]; then
    if ! echo "$PATH" | grep -q "$INSTALL_DIR"; then
        printf "%b\n" "${RED}Warning: $INSTALL_DIR is not in your PATH!${NC}"
        printf "%b\n" "You MUST add it to your ~/.bashrc, ~/.zshrc, or profile before you can run it:"
        printf "%b\n" "  export PATH=\"$INSTALL_DIR:\$PATH\""
    fi
fi

printf "%b\n" ""
printf "%b\n" "${GREEN}dynpipe is ready to use!${NC}"
printf "%b\n" "Try running: ${BLUE}dynpipe${NC}"
