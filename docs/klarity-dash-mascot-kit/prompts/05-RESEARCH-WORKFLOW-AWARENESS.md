# Pass 5 — Research workflow awareness

Act as a product experience engineer and character behavior designer.

Dash is Klarity's research companion, not a generic animated chatbot. Connect expressions to real product state.

First inspect existing frontend state, API responses, events and workflow lifecycle. Do not invent new backend events or fake progress.

Suggested mapping:
- Project/research discovery starts → curious and attentive.
- Papers are being read/analyzed → focused/thoughtful.
- Awaiting user approval → patient, gentle waiting.
- A paper is approved → small happy acknowledgment.
- Evidence connection found → interested/excited.
- Research gap identified → curious/surprised.
- Literature review successfully completed → brief celebration.
- New relevant paper detected → attentive greeting.
- Recoverable error → concerned but reassuring.
- Long idle → relaxed, occasional boba activity.

Implementation rules:
1. Map only states that exist in the app.
2. Keep a single current high-level mascot mood/state.
3. Prioritize user interaction over background reactions.
4. Prioritize error/important feedback over idle activities, but never obscure actual error UI.
5. Use short reactions; do not celebrate every minor event.
6. Prevent repeated events from replaying the same animation continuously.
7. Provide a neutral fallback for unknown states.

Test each mapped state using real flows or safe local fixtures. Document the source event/state and resulting reaction.
