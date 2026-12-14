# Web scanner decision (PROVE-49)

The dashboard and navigation open the same Scan page. The input receives keyboard focus on entry. A USB keyboard scanner sends the code and Enter. Camera capture starts only when the user activates the camera panel. Browsers require a secure context (HTTPS or localhost) and camera permission. Keyboard input remains available if permission is denied.

Use BarcodeDetector when it supports Data Matrix, QR, Code 128 and retail barcodes. Otherwise load @zxing/library 0.23.0 on demand. This keeps the decoder out of the initial bundle and processes frames locally. A held code is suppressed until it leaves the frame. A deliberate re-scan can increase the pending amount. Leaving the page releases the camera.

The session resolves ordinary codes through Grocy. Product Grocycodes use the product ID and validate any stock ID against that product before consumption or opening. Recipe, chore and battery codes navigate to the relevant records. Malformed Grocycodes never go to external lookup.

For an unknown barcode, Grocy's configured lookup plugin supplies the suggestion. Show the configured provider when known. A matching HTTPS picture can prefill the new product form. The app fetches it without credentials, validates its format and size and uploads it to Grocy only on save. An unavailable picture does not block manual creation.
