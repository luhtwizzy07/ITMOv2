# Use Homebrew Node 22 on macOS when it is available, without changing the shell.
ifneq ($(wildcard /opt/homebrew/opt/node@22/bin/node),)
export PATH := /opt/homebrew/opt/node@22/bin:$(PATH)
endif

LAB := ../practice_04/lab
.PHONY: setup api dev build test test-api test-e2e check

setup:
	cd frontend && npm ci
	cd frontend && npx playwright install chromium

api:
	python3 $(LAB)/web_server.py

dev:
	cd frontend && npm run dev

build:
	cd frontend && npm run build

test:
	cd frontend && npm test

test-api:
	cd $(LAB) && sh scripts/check.sh all

test-e2e:
	cd frontend && npm run test:e2e

check: test-api build test test-e2e
