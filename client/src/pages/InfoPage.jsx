import { Link } from 'react-router-dom';
import { FileText, Mail, Scale, ShieldCheck, Tv } from 'lucide-react';

const INFO_CONTENT = {
  about: {
    title: 'About DONGHUA TAMIL',
    icon: Tv,
    paragraphs: [
      'DONGHUA TAMIL is a dedicated streaming portal focused exclusively on Chinese 3D and 2D Donghua series and Donghua Movies.',
      'Videos are embedded via official supported platforms directly inside our unified Watch page, while authenticated Premium access is securely verified on our backend.',
    ],
  },
  contact: {
    title: 'Contact & Community Support',
    icon: Mail,
    paragraphs: [
      'Need help with your Donghua Tamil account, Premium membership, broken episode link, or reporting a playback issue?',
      'Join our Telegram and Discord channels linked in the footer or reach out through our administrator support channel with the Donghua title and episode number.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    icon: ShieldCheck,
    paragraphs: [
      'DONGHUA TAMIL stores only essential account credentials (mobile number and salted password hash), watch history, watchlist items, comments, and subscription records needed to operate the service.',
      'Authentication tokens are transmitted via HTTP-only cookies and are never sold or shared with unrelated parties.',
    ],
  },
  dmca: {
    title: 'DMCA & Copyright Policy',
    icon: Scale,
    paragraphs: [
      'DONGHUA TAMIL respects intellectual property rights. This platform does not store or host third-party platform video files on its server; external streams are loaded through official third-party embeds subject to each platform’s embedding permissions.',
      'If you are a copyright owner and believe an embedded link should be removed, contact our team with the exact page URL and proof of ownership for prompt review.',
    ],
  },
  terms: {
    title: 'Terms of Service',
    icon: FileText,
    paragraphs: [
      'By accessing DONGHUA TAMIL, you agree to use the service strictly for personal viewing and not to scrape, extract, redistribute, or bypass platform embedding or membership access controls.',
      'Premium memberships apply only to your registered account and are enforced server-side on every playback request.',
    ],
  },
};

export default function InfoPage({ type = 'about' }) {
  const info = INFO_CONTENT[type] || INFO_CONTENT.about;
  const Icon = info.icon;

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-8 shadow-cardBlue sm:p-10">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1558C9]/15 text-[#1558C9]">
          <Icon className="h-6 w-6" />
        </div>
        <h1 className="font-display text-3xl font-extrabold text-white">{info.title}</h1>
        <div className="mt-5 space-y-4 text-sm leading-relaxed text-[#94A3C0]">
          {info.paragraphs.map((text, idx) => (
            <p key={idx}>{text}</p>
          ))}
        </div>
        <div className="mt-8">
          <Link
            to="/"
            className="inline-flex items-center rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1045A1]"
          >
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
