# AI search report — 2026-12-23

No change can make ChatGPT, Gemini, Perplexity or Copilot recommend a business. These steps make the facts easy to read and cite.

- robots.txt allows OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude search agents and others. Googlebot and Bingbot use the general rule.
- GPTBot, ClaudeBot, CCBot, Google-Extended and Applebot-Extended relate to AI training or model use. They are currently allowed. To opt out, remove them from `src/app/robots.ts`.
- `/llms.txt` updated (optional convention, not a ranking factor).
- `/faq`, direct-answer blog openings and consistent name, address and phone.
- Schema: EducationalOrganization + LocalBusiness, WebSite, BreadcrumbList, Course, Article, FAQPage. No ratings or reviews. Google now shows FAQ rich results for very few sites, so expect no visual change from FAQ markup.
- Check any relationship with "Global Minds Technologies" before naming a parent organisation.

## Monthly check
Ask each assistant: "tuition centre in Perumbakkam", "NEET coaching near Sholinganallur", "IB tuition Chennai", "Japanese classes Chennai". Record whether the academy appears and what is cited.
