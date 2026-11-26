#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p ../../bin
swiftc -O main.swift -o ../../bin/webot-ocr
codesign --force --sign - ../../bin/webot-ocr
echo "built $(cd ../../bin && pwd)/webot-ocr"
