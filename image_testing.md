# PokeVault — Image / Vision Testing Playbook

Save this file per the emergentintegrations image testing rules.

## Image Handling Rules
- Always use base64-encoded images for all `/api/scan` tests.
- Accepted formats: JPEG, PNG, WEBP only.
- Do not use SVG, BMP, HEIC.
- Every image must contain a real Pokémon card with visible features (name at top, HP, artwork, card number bottom-left).
- Resize large images to reasonable bounds (max ~1500px longest edge) before base64 encoding.
- If a source is GIF/APNG/WEBP animation, extract the first frame only.
- Re-detect MIME after any conversion (e.g. jpg-labeled bytes that turn out to be PNG).

## Sample flow
1. Prepare a good-quality photo of a Pokémon card (single card, well-lit, no glare).
2. Base64-encode: `base64 -w0 path/to/card.jpg`
3. POST:
   ```
   curl -X POST "$BACKEND/api/scan" \
     -H "Authorization: Bearer <session_token>" \
     -H "Content-Type: application/json" \
     -d '{"image_base64":"<base64 string>"}'
   ```
4. Expect JSON: `{ recognition: {name, set_name, number, hp, rarity, confidence}, matches: [...], best_match: <slim card> }`

## Common failure modes
- Blurry / partial card → low confidence, matches may be wrong.
- Fan art / non-English cards → recognition may still name the Pokémon but set match may miss.
- Empty result → `best_match` will be null; recognition returns name if any.
