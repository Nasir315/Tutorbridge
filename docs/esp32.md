# Curiosity Kit (ESP32)

The kit is a small board the student leaves near a plant. It sends four numbers. It does not send a name, a photo, or a place.

## What it sends

Every reading is JSON:

```json
{"temperature_c": 27.5, "humidity_pct": 55, "soil_pct": 22, "light_pct": 80}
```

- `temperature_c` is degrees Celsius, from -20 to 80.
- `humidity_pct`, `soil_pct`, and `light_pct` are from 0 to 100.
- Soil under 30 is labelled Dry, 30 to 70 is OK, and over 70 is Wet. That label is a simple rule, not a lab measurement.

Send the device key in the header `x-device-key`. The server stores only a SHA-256 hash of the key. The function `ingest-reading` does not use a user login. In `supabase/config.jsonc` it has `verify_jwt` set to false. Deploy that function with JWT verification off (`--no-verify-jwt` if you deploy it on its own).

Wait at least 20 seconds between readings. A faster post gets HTTP 429. An unknown or inactive key gets HTTP 401.

## Example wiring

This is one example for a common ESP32 dev board. If your board already uses these pins, pick other free ones. A mentor should check the sensor sheet before a student connects anything.

- DHT22 data pin to GPIO 4, with the sensor's power pin on 3.3V and ground on GND.
- A capacitive soil sensor's analog pin to GPIO 34 (an input-only ADC pin). Power it from 3.3V.
- A light sensor analog pin to GPIO 35.
- Do not use mains electricity, and do not put a bare board in water.

The sketch should read the sensors, map the analog values into 0–100 yourself, and POST the JSON above to:

`https://<your-project>.supabase.co/functions/v1/ingest-reading`

Header: `x-device-key: <the key your admin saved for this device>`

The phone app only reads the numbers. It does not talk to the board directly.
