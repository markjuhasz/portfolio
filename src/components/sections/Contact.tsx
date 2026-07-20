import Image from "next/image";

export function Contact() {
  return (
    <section id="contact" className="section-shell">
      <h2 className="mb-12 font-serif text-3xl text-[var(--text)]">Contact</h2>
      <div className="grid gap-12 md:grid-cols-[1fr_200px] md:items-start">
        <ul className="flex flex-col gap-6 text-lg">
          <li>
            <a
              id="email"
              href="mailto:designer@example.com"
              className="text-[#fbbf24] underline-offset-4 hover:underline"
            >
              designer@example.com
            </a>
          </li>
          <li>
            <a
              id="linkedin"
              href="https://linkedin.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--text)] underline-offset-4 hover:underline"
            >
              LinkedIn
            </a>
          </li>
          <li>
            <a
              id="cv"
              href="/cv.pdf"
              className="text-[var(--text)] underline-offset-4 hover:underline"
            >
              Download CV (PDF)
            </a>
          </li>
        </ul>
        <div className="relative aspect-square w-full max-w-[200px] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <Image
            src="/images/portrait.svg"
            alt="Portrait placeholder"
            fill
            className="object-cover"
            sizes="200px"
          />
        </div>
      </div>
    </section>
  );
}
