"""Generate PokéVault Google Play app icon via Gemini Nano Banana."""
import asyncio, os, base64, sys
from pathlib import Path
from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, UserMessage

load_dotenv()

OUT_DIR = Path("/app/frontend/assets/images")
OUT_DIR.mkdir(parents=True, exist_ok=True)

PROMPTS = [
    (
        "pokevault-v1",
        (
            "Design a professional mobile app icon for a Pokemon trading card portfolio app called 'PokeVault'. "
            "Style: modern, premium, flat vector, bold, with a subtle 3D depth. "
            "Center: a golden shield / vault emblem with a single stylized playing-card silhouette inside it, "
            "topped by a small amber-gold pokéball-inspired accent (do NOT copy the exact Pokémon trademark ball, "
            "create an original vault-like sphere with a horizontal band and small circular emblem). "
            "Color palette: deep charcoal black background (#0C0C0C) with gradient to graphite, "
            "vibrant amber-gold accent (#F59E0B), subtle warm glow. "
            "No text, no letters, no numbers. Perfectly centered, symmetric, minimal, high-contrast. "
            "Aspect: square 1:1, edge-to-edge composition. Suitable for Google Play Store 1024x1024 icon. "
            "Clean silhouette, no clipping to edges. Photorealistic rendering with matte finish."
        ),
    ),
    (
        "pokevault-v2",
        (
            "Premium mobile app icon design for 'PokeVault' - a Pokemon card collection tracker. "
            "Concept: a stylized closed vault door in the center, viewed from front, made of brushed gold metal, "
            "with a single trading-card outline etched into its surface. "
            "Small circular emblem at the top of the vault (original design, not the copyrighted Pokéball). "
            "Dark warm charcoal background with a soft radial amber glow behind the vault. "
            "Style: flat-modern with subtle 3D lighting, crisp edges, professional. "
            "Colors: black (#0C0C0C), gold amber (#F59E0B), warm bronze highlights. "
            "No text, no words. 1024x1024 square, centered, safe zone padding of 10% around edges. "
            "Google Play Store quality."
        ),
    ),
    (
        "pokevault-v3",
        (
            "App icon: an abstract fanned deck of Pokemon-style trading cards forming a subtle 'V' shape "
            "for 'Vault'. Three overlapping card silhouettes in gold amber gradient tones, "
            "with tiny sparkle highlights suggesting rarity and value. Card corners visible, minimal detail. "
            "Background: deep black (#0C0C0C) with a very subtle warm amber glow behind cards. "
            "Style: modern flat-3D, premium, minimalist, symmetric composition. "
            "No text, letters or numbers anywhere. Centered, edge padding. "
            "1024x1024 square icon suitable for Google Play Store and iOS App Store. "
            "Bold enough to be recognizable at 48x48px."
        ),
    ),
]


async def gen_one(name: str, prompt: str) -> None:
    api_key = os.getenv("EMERGENT_LLM_KEY")
    chat = LlmChat(
        api_key=api_key,
        session_id=f"icon-{name}",
        system_message="You are a professional mobile app icon designer.",
    )
    chat.with_model("gemini", "gemini-3-pro-image-preview").with_params(modalities=["image", "text"])
    msg = UserMessage(text=prompt)
    text, images = await chat.send_message_multimodal_response(msg)
    print(f"[{name}] text response len={len(text) if text else 0} images={len(images or [])}")
    if not images:
        print(f"[{name}] no image returned")
        return
    img = images[0]
    data = base64.b64decode(img["data"])
    path = OUT_DIR / f"{name}.png"
    path.write_bytes(data)
    print(f"[{name}] saved -> {path} ({len(data)} bytes)")


async def main() -> None:
    for name, prompt in PROMPTS:
        try:
            await gen_one(name, prompt)
        except Exception as e:
            print(f"[{name}] FAILED: {e}")


if __name__ == "__main__":
    asyncio.run(main())
