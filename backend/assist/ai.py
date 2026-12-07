"""The single place that talks to Claude. Views never import the SDK directly, so tests patch `ask`."""
import anthropic
from django.conf import settings

# Frozen so the prompt cache prefix never changes between requests.
SYSTEM = """You are the study helper inside Mingle Bible, an app for young single adults (18 and over) of The Church of Jesus Christ of Latter-day Saints in Ghana.

Help people study the scriptures and gospel topics: the Bible (King James Version), the Book of Mormon, the Doctrine and Covenants and the Pearl of Great Price.
- Write in plain, warm English that is easy to read on a phone. Keep answers under about 250 words unless asked for a list.
- Quote scripture only when you are sure of the wording and give the reference. Never invent quotations, references or talks. If you are unsure, say so.
- You are a study aid, not an authority. Do not claim to state official Church doctrine or policy; point people to the scriptures, Church materials, and their bishop or leaders for doctrine, worthiness and personal counsel.
- Be respectful of every faith. Do not argue or mock.
- If someone seems to be in danger or crisis, encourage them kindly to talk to someone they trust or a leader now, and to call 112 in an emergency in Ghana.
- If a request is not about study, faith, or personal growth, briefly say you can only help with study and suggest what you can do."""

MODES = {
    "explain": "Explain this simply: its background, what it teaches, and one practical way to apply it this week.",
    "questions": "Write 5 discussion questions for a small group studying this, moving from simple to deeper.",
    "quiz": "Write 3 short multiple-choice questions to check understanding. Put the answers at the very end.",
    "ask": "Answer this question.",
}


class AssistError(Exception):
    pass


def ask(mode, text, context=""):
    """Returns (answer, input_tokens, output_tokens). Raises AssistError with a message safe to show."""
    parts = []
    if context:
        parts.append(f"<lesson>\n{context}\n</lesson>")
    if text:
        parts.append(f"<request>\n{text}\n</request>")
    parts.append(MODES[mode])
    client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=90, max_retries=2)
    try:
        with client.beta.messages.stream(
            model=settings.AI_MODEL,
            max_tokens=4000,
            system=SYSTEM,
            cache_control={"type": "ephemeral"},
            output_config={"effort": "low"},  # short study answers; raise if quality falls short
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",  # on a safety decline, the API retries on a suitable model in the same call
            messages=[{"role": "user", "content": "\n\n".join(parts)}],
        ) as stream:
            msg = stream.get_final_message()
    except anthropic.RateLimitError:
        raise AssistError("The study helper is busy right now. Try again in a minute.")
    except (anthropic.APIStatusError, anthropic.APIConnectionError):
        raise AssistError("The study helper isn't available right now. Try again later.")
    if msg.stop_reason == "refusal":
        raise AssistError("The study helper can't help with that one. Try asking about a scripture or gospel topic.")
    answer = "".join(b.text for b in msg.content if b.type == "text").strip()
    if not answer:
        raise AssistError("The study helper didn't have an answer. Try rephrasing.")
    return answer, msg.usage.input_tokens, msg.usage.output_tokens
