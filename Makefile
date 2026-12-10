# Thin wrapper over the npm scripts so every target behaves the same on
# Linux, macOS and Windows. Recipes are single commands with no shell syntax.
# Requires GNU Make, Node 24 and npm; see docs/development.md.

NPM := npm

.DEFAULT_GOAL := help

.PHONY: help install start build lint lint-fix format format-check typecheck \
	test test-watch coverage coverage-changed test-tools e2e visual baselines \
	testenv-up testenv-down testenv-seed testenv-reset android android-sync \
	android-open check check-all clean

help: ## List targets
	@node scripts/make-help.mjs

install: ## Install exact dependencies from the lockfile
	$(NPM) ci

start: ## Run the web app dev server
	$(NPM) start

build: ## Production web build
	$(NPM) run build

lint: ## ESLint and Stylelint
	$(NPM) run lint

lint-fix: ## Fix lint problems where possible
	$(NPM) run lint:fix

format: ## Format with Prettier
	$(NPM) run format

format-check: ## Check formatting
	$(NPM) run format:check

typecheck: ## Type-check app, specs and tooling
	$(NPM) run typecheck

test: ## Unit and component tests
	$(NPM) test

test-watch: ## Unit tests in watch mode
	$(NPM) run test:watch

coverage: ## Unit tests with the 85% coverage gate
	$(NPM) run test:coverage

coverage-changed: ## Coverage gate on lines changed since master
	$(NPM) run coverage:changed

test-tools: ## Tests for repository tooling
	$(NPM) run test:tools

e2e: ## Playwright end-to-end and accessibility tests
	$(NPM) run e2e

visual: ## All Playwright tests including visual comparison
	$(NPM) run e2e:visual

baselines: ## Regenerate visual baselines in Docker
	$(NPM) run e2e:update-baselines

testenv-up: ## Start the disposable Grocy and Barcode Buddy
	$(NPM) run testenv:up

testenv-seed: ## Seed the test environment
	$(NPM) run testenv:seed

testenv-reset: ## Recreate and seed the test environment
	$(NPM) run testenv:reset

testenv-down: ## Remove the test environment and its data
	$(NPM) run testenv:down

android: ## Android debug APK
	$(NPM) run android:build:debug

android-sync: ## Web build and Capacitor sync
	$(NPM) run android:sync

android-open: ## Open the Android project in Android Studio
	$(NPM) run android:open

check: ## All fast checks: format, lint, types, tests, coverage, build
	$(NPM) run check

check-all: ## check plus e2e, visual comparison and the Android build
	$(NPM) run check:all

clean: ## Remove build, coverage and report output
	node scripts/clean.mjs
