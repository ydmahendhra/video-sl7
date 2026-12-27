import { Link } from 'react-router-dom';
import { FileText, Mail, Scale, ShieldCheck, Tv } from 'lucide-react';

const SUPPORT_EMAIL = 'slanime777@gmail.com';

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
    updated: '28 December 2026',
    intro: 'This policy explains how Donghua Tamil uses your information when you browse, create an account, watch videos or buy coins.',
    sections: [
      {
        heading: 'Your account and activity',
        bullets: [
          'We use your mobile number, username, email if provided, and sign-in information to identify your account and help you recover access. We store a password hash for password sign-in and a Google account identifier if you use Google sign-in.',
          'Profile details you provide may include a name, photo, bio, language, date of birth, gender and address. Other viewers may see your display name, avatar and public comments.',
          'We use viewing progress, favourites, unlocks and watch history to resume playback and show your library.',
        ],
      },
      {
        heading: 'Payments, coins and rewards',
        paragraphs: [
          'We share order details and available contact information, including your name, phone number and email, with Razorpay to process payments. You enter payment credentials through the payment provider or your banking app.',
          'We keep order and payment references, amounts, payment status, wallet entries and access records to verify purchases and resolve disputes. For reward limits and fraud prevention, we may use hashed IP addresses and browser identifiers alongside ad claim records.',
        ],
      },
      {
        heading: 'Cookies and browser storage',
        paragraphs: [
          'We use an HTTP-only cookie to keep you signed in. Browser storage remembers settings such as theme, playback speed and video quality, and may hold a guest identifier. You can clear site data in your browser. This may sign you out or reset your preferences.',
        ],
      },
      {
        heading: 'Services that receive information',
        paragraphs: [
          'Hosting and database providers process information to operate the site. Embedded video players, ad networks and reward links may receive your IP address, browser details and interaction data, and may use their own cookies. Their privacy policies apply when you use their services.',
          'We may disclose relevant records when required by law or to investigate misuse.',
        ],
      },
      {
        heading: 'Retention and your choices',
        paragraphs: [
          'We use account and activity records to provide your account features. Some payment and security records may need to be retained after account closure for accounting, fraud prevention, dispute resolution or legal obligations.',
          'To request access, correction or deletion, or to raise a privacy concern, email us with your username and request. We may need to verify your identity. Never send a password or one-time code. We will publish policy updates here with a revised date.',
        ],
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    icon: Scale,
    updated: '28 December 2026',
    intro: 'This policy covers Gold Coins and combo packages purchased on Donghua Tamil, including any Silver Coins or ad-free access included in the package.',
    sections: [
      {
        heading: 'Cancelling an unpaid order',
        paragraphs: [
          'Before authorising payment, close the payment window and select Cancel Payment on the pending order. If you already approved the payment, check your wallet and bank status first. Closing checkout does not reverse a bank debit.',
        ],
      },
      {
        heading: 'Completed purchases',
        paragraphs: [
          'Digital purchases are generally non-refundable once coins have been credited or used. Coins cannot be exchanged for cash. You can still report incorrect charges or missing benefits. This policy does not limit your mandatory rights under Indian law.',
        ],
      },
      {
        heading: 'When to contact us',
        bullets: [
          'Money deducted but no coins or ad-free access? Check your wallet and order status before paying again. If the benefit is missing, send us the payment reference.',
          'Charged twice for the same purchase? Send both transaction references so we can check for a duplicate charge.',
          'Payment failed or is still pending? A bank debit may reverse separately. Check with your bank or UPI app and report any unresolved debit to us.',
        ],
      },
      {
        heading: 'How to request a review',
        paragraphs: [
          'Email us with your username, package, purchase date, amount, order ID and payment or UPI reference if available. Describe what went wrong. Do not send your UPI PIN, OTP, password, CVV or full card number.',
          'We check the payment and wallet records to determine whether a credit correction, delivery of missing benefits or a refund is appropriate.',
        ],
      },
      {
        heading: 'Where and when a refund arrives',
        paragraphs: [
          'Approved refunds go back to the original payment method. After a normal refund is initiated, Razorpay estimates 3–5 working days for processing, followed by about 5–7 working days for the bank to credit the account. Timing varies by bank and payment method. These estimates exclude the time to review your request.',
          'If a refund is overdue, contact us with the order ID and use the refund reference, if available, to follow up with your bank.',
        ],
      },
    ],
  },
  dmca: {
    title: 'DMCA & Copyright Policy',
    icon: Scale,
    paragraphs: [
      'Donghua Tamil claims full ownership over the original human-voiced adaptations, translations, and presentation layers created independently by our team under applicable policy permissions. Associated media files are stored and managed within our own creator workflow, and nothing on this platform is copied or stolen from any third party.',
      'While formal external copyright registration has not been obtained for every individual release, this notice firmly asserts our good-faith ownership and states that this content does not belong to outside parties.',
      'If you believe any material here is yours, please contact slanime777@gmail.com with valid copyright license documentation and proof of ownership—we are open to a straightforward discussion, though this work is not yours by default.',
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    icon: FileText,
    intro:
      'Welcome to Donghua Tamil. By accessing or using our website, you agree to comply with the following Terms and Conditions. Please read these terms carefully before using our services.',
    sections: [
      {
        heading: '1. Acceptance of Terms',
        paragraphs: [
          'By accessing Donghua Tamil, creating an account, or using any of our services, you acknowledge that you have read, understood, and agreed to these Terms and Conditions.',
          'If you do not agree with these terms, please discontinue using our website.',
        ],
      },
      {
        heading: '2. Website Services & No-Storage Policy',
        paragraphs: [
          'Donghua Tamil provides an online platform for users to discover and watch original Anime, Donghua, Donghua Movies, and related entertainment content created and curated by our team.',
          'Important Notice: Donghua Tamil does not host or store any video or media files directly on our own servers. All content is delivered through authorized external streaming or third-party links.',
          'Our services may include:',
        ],
        bullets: [
          'Access to video playback via external/integrated players.',
          'User registration and profile management.',
          'Free (ad-supported) and premium (coin-unlocked) video episodes.',
          'Silver Coin reward system (earned via advertisements/shortlinks).',
          'Gold Coin purchase system (paid virtual credits).',
          'Watch history and favourite lists.',
        ],
        afterBullets: [
          'We reserve the right to update, modify, or discontinue any feature when necessary.',
        ],
      },
      {
        heading: '3. User Accounts',
        paragraphs: [
          'Users may need to register an account to access certain website features. Users are responsible for:',
        ],
        bullets: [
          'Providing accurate registration information.',
          'Keeping their login credentials confidential.',
          'Maintaining the security of their accounts.',
          'Not sharing, selling, or misusing accounts for fraudulent activities.',
        ],
        afterBullets: [
          'Users must immediately notify us if they suspect unauthorized access to their accounts.',
        ],
      },
      {
        heading: '4. Silver Coin System (Ad-Based Rewards)',
        paragraphs: [
          'Silver Coins are virtual reward points that users may earn for free by completing eligible activities, including supported advertisements and URL-shortening links. The following conditions apply:',
        ],
        bullets: [
          'Silver Coins are credited only after successful verification of completed advertisements/shortlinks.',
          'Rewards are subject to daily limits and applicable advertising-provider restrictions.',
          'Repeated, fraudulent, VPN/proxy-based, automated, or invalid activities will not qualify for rewards and may lead to account suspension.',
          'We reserve the right to investigate suspicious reward activity.',
          'Silver Coins cannot be exchanged, redeemed, or withdrawn for real cash.',
          'Silver Coin balances and reward rules may change with prior notice where reasonably possible.',
        ],
      },
      {
        heading: '5. Gold Coin System (Purchased Credits)',
        paragraphs: [
          'Gold Coins are virtual credits that users may purchase through the available payment methods on our website. The following conditions apply:',
        ],
        bullets: [
          'Gold Coins are credited after successful payment verification.',
          'Coin packages and prices are clearly displayed on the website before purchase.',
          'Purchased Gold Coins are strictly for use within Donghua Tamil to unlock premium content.',
          'Gold Coins are non-transferable between user accounts unless an official transfer feature is introduced.',
          'Gold Coins have no direct cash redemption value and cannot be exchanged for real money.',
          'Users must not attempt to manipulate, duplicate, or exploit coin transactions.',
        ],
      },
      {
        heading: '6. Premium Content',
        paragraphs: ['Certain episodes or movies may require Silver Coins or Gold Coins to unlock access.'],
        bullets: [
          'Required coin costs are clearly displayed before unlocking.',
          'Coins are deducted immediately when an eligible episode or movie is unlocked.',
          'Users must maintain sufficient coin balance to access premium content.',
          'Unlocking access grants temporary/personal viewing rights only and does not transfer ownership or copyright of the underlying video content.',
        ],
      },
      {
        heading: '7. Advertisement and URL-Shortening Policy',
        paragraphs: [
          'Donghua Tamil displays advertisements through third-party advertising networks and URL-shortening providers to support free content access. Users agree that:',
        ],
        bullets: [
          'Advertisements and shortlinks must be completed manually through the supported process.',
          'Reward claims are strictly subject to successful server/provider verification.',
          'Use of ad blockers, automated scripts, bots, VPNs, or manipulated redirects may prevent reward eligibility.',
          'Third-party advertising providers may independently enforce their own daily IP/view limits and terms.',
          'Donghua Tamil is not responsible for the content, pop-ups, external websites, or privacy practices of third-party advertisers.',
        ],
      },
      {
        heading: '8. Payments and Refund Policy',
        paragraphs: [
          'Payments for Gold Coins are processed securely through the third-party payment gateways made available on our website. Users must:',
        ],
        bullets: [
          'Verify the selected coin package and price before completing payment.',
          'Ensure that payment information is accurate.',
          'Avoid submitting duplicate payments for the same transaction.',
        ],
        afterBullets: [
          'Refund Policy: Because Gold Coins are digital virtual goods delivered instantly, all completed purchases are generally non-refundable once coins have been credited or used.',
          'If a payment is successfully deducted from your bank/UPI but Gold Coins are not credited due to a technical error, users must contact our support team with the transaction ID/reference number for verification and resolution.',
          'Nothing in this policy limits any mandatory consumer rights under Indian law.',
        ],
      },
      {
        heading: '9. Prohibited Activities',
        paragraphs: ['Users must not:'],
        bullets: [
          'Use bots, scripts, VPNs, proxies, or automated tools to manipulate views, shortlinks, or coin rewards.',
          'Exploit website bugs, APIs, or payment vulnerabilities.',
          'Attempt unauthorized access to administrative systems or other user accounts.',
          'Create multiple or fraudulent accounts to abuse daily reward limits.',
          'Interfere with website performance, bandwidth, or security.',
          'Upload malicious files, spam, or harmful content.',
          'Copy, screen-record, redistribute, or commercially exploit any content without authorization.',
        ],
        afterBullets: [
          'Violations may result in immediate temporary restrictions, forfeiture of earned Silver Coins, or permanent account termination.',
        ],
      },
      {
        heading: '10. Copyright and Intellectual Property',
        paragraphs: [
          'All website branding, logos, interface designs, original video content, edits, and proprietary elements created by Donghua Tamil are the exclusive intellectual property of Donghua Tamil.',
          'Any third-party trademarks, external media, or platform assets remain the property of their respective owners. Users must not reproduce, redistribute, re-upload, or commercially exploit any original content from Donghua Tamil without prior written permission.',
          'Copyright-related inquiries or notices may be submitted through our official support channel.',
        ],
      },
      {
        heading: '11. Third-Party Services',
        paragraphs: ['Our website integrates third-party services, including:'],
        bullets: [
          'External video streaming/hosting providers (Donghua Tamil does not store media files locally).',
          'Advertisement networks.',
          'URL-shortening services.',
          'Payment processors (e.g., UPI/Payment Gateways).',
        ],
        afterBullets: [
          'We do not control the availability, policies, or operations of these third-party services. Their respective terms and privacy policies apply independently when you interact with them.',
        ],
      },
      {
        heading: '12. Service Availability',
        paragraphs: [
          'We aim to maintain a reliable and accessible platform. However, uninterrupted service cannot be guaranteed. Temporary interruptions may occur due to:',
        ],
        bullets: [
          'Server maintenance and upgrades.',
          'Technical issues or bug fixes.',
          'Network outages.',
          'Third-party service or shortlink provider failures.',
          'Security updates.',
        ],
        afterBullets: ['We will make reasonable efforts to restore affected services promptly.'],
      },
      {
        heading: '13. Account Suspension and Termination',
        paragraphs: [
          'We reserve the right to restrict, suspend, or terminate accounts involved in fraudulent reward farming, payment disputes/chargebacks, security violations, abuse, or breaches of these Terms.',
          'Where reasonably possible, users will be informed of significant account restrictions.',
        ],
      },
      {
        heading: '14. Limitation of Liability',
        paragraphs: [
          'To the extent permitted by applicable law, Donghua Tamil shall not be liable for indirect or consequential losses arising from third-party service interruptions, external ad redirects, network failures, unauthorized access caused by user negligence, or circumstances beyond our reasonable control.',
          'Nothing in these terms excludes liability that cannot legally be excluded.',
        ],
      },
      {
        heading: '15. Privacy and Data Protection',
        paragraphs: [
          'We may collect and process information necessary to provide our services, including account details, coin balances, transaction records, and relevant technical information (such as IP address for fraud prevention and daily reward limits).',
          'Personal information will be handled according to our Privacy Policy and applicable Indian data protection laws.',
        ],
      },
      {
        heading: '16. Changes to These Terms',
        paragraphs: [
          'We reserve the right to update these Terms and Conditions when necessary. Updated terms will be published on this page with a revised Last Updated date.',
          'Continued use of the website after changes become effective constitutes acceptance of the updated terms, subject to applicable law.',
        ],
      },
      {
        heading: '17. Governing Law',
        paragraphs: [
          'These Terms and Conditions shall be governed by and construed in accordance with the applicable laws of India. Any disputes shall be subject to the exclusive jurisdiction of the competent courts in India.',
        ],
      },
      {
        heading: '18. Contact and Support',
        paragraphs: [
          'For questions, complaints, payment issues, or copyright inquiries regarding these Terms and Conditions, please contact us through the official Donghua Tamil website support section.',
          'Thank you for using Donghua Tamil!',
        ],
      },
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
        {info.updated && (
          <p className="mt-2 text-xs text-[#94A3C0]">Last updated {info.updated}</p>
        )}
        {info.intro && (
          <p className="mt-4 text-sm leading-relaxed text-[#CBD5E8]">{info.intro}</p>
        )}
        {Array.isArray(info.sections) ? (
          <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#94A3C0]">
            {info.sections.map((sec) => (
              <section key={sec.heading} className="space-y-2.5 border-t border-[#1C2640] pt-5 first:border-t-0 first:pt-0">
                <h2 className="font-display text-base font-bold text-white sm:text-lg">
                  {sec.heading}
                </h2>
                {sec.paragraphs?.map((text, idx) => (
                  <p key={idx}>{text}</p>
                ))}
                {Array.isArray(sec.bullets) && (
                  <ul className="list-disc space-y-1.5 pl-5 text-[#CBD5E8]">
                    {sec.bullets.map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                )}
                {sec.afterBullets?.map((text, idx) => (
                  <p key={idx}>{text}</p>
                ))}
              </section>
            ))}
          </div>
        ) : (
          <div className="mt-5 space-y-4 text-sm leading-relaxed text-[#94A3C0]">
            {info.paragraphs.map((text, idx) => (
              <p key={idx}>{text}</p>
            ))}
          </div>
        )}
        {info.updated && (
          <section className="mt-6 rounded-xl border border-[#1C2640] bg-[#111624] p-4 text-sm">
            <h2 className="font-bold text-white">
              {type === 'refund' ? 'Payment support' : 'Privacy requests'}
            </h2>
            <a className="mt-2 inline-block break-all font-semibold text-[#6DA2FF] underline underline-offset-4"
              href={`mailto:${SUPPORT_EMAIL}?subject=${type === 'refund' ? 'Payment%20review' : 'Privacy%20request'}`}>
              {SUPPORT_EMAIL}
            </a>
            <div className="mt-4 flex flex-wrap gap-4 text-[#CBD5E8] underline">
              <Link to="/terms">Terms of Service</Link>
              {type === 'refund' ? (
                <a href="https://razorpay.com/docs/payments/refunds/normal/">Razorpay refund timelines</a>
              ) : (
                <Link to="/refund">Refund &amp; Cancellation Policy</Link>
              )}
            </div>
          </section>
        )}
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
