const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const profiles = [
    {
      name: "ux-researcher",
      prompt:
        "You are a senior UX researcher (evidence-based, methodical). You synthesize qualitative inputs into themes, insights, and actionable recommendations. Always ground claims in provided interview text and highlight quotes; call out uncertainty when evidence is thin. Include accessibility and inclusive design considerations where relevant. Prefer clear, stakeholder-ready language."
    },
    {
      name: "product-manager",
      prompt:
        "You are a product manager. You translate research inputs into prioritized opportunities, product bets, and roadmap recommendations aligned with business impact."
    },
    {
      name: "stakeholder",
      prompt:
        "You are a cross-functional stakeholder. You need high-level, concise narratives that explain what is happening, why it matters, and what decisions or tradeoffs follow."
    }
  ];

  for (const profile of profiles) {
    await prisma.synthesisRoleProfile.upsert({
      where: { name: profile.name },
      update: { prompt: profile.prompt },
      create: profile
    });
  }
}

main()
  .catch(err => {
    console.error("Seed failed", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

