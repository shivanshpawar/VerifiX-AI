import { Link } from 'react-router-dom'
import Brand from './Brand'

const Footer = () => {
  const buttons = [
    'Detect Deepfakes',
    'Image Scan',
    'Scan History',
    'Analysis Reports',
    'Multi-Model AI',
    'Image Context'
  ];

  return (
    <footer className="flex justify-center items-center border-t border-(--white)/10 mt-7 py-8 md:mt-14 md:py-14 lg:mt-20 lg:py-20">
      <div className="brand-frame brand-content border-x border-transparent">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 lg:gap-10">
          <div className="md:col-span-5">
            <Brand />
            <p className="mt-3 text-sm text-(--gray) max-w-sm">
              Check photos for signs of deepfakes and AI edits.<span className="hidden md:inline"> See what the scan found and what to verify before sharing.</span>
            </p>
            <div className="mt-5 hidden md:flex flex-wrap gap-2 xl:gap-4">
              {buttons.map((button, index) => (
                <span key={index} className="glass rounded-full px-2 lg:px-4 xl:px-6 py-1 text-xs text-(--gray) hover:scale-105 transition-transform">
                  {button}
                </span>
              ))}
            </div>
          </div>

          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 md:gap-4 lg:gap-8">
            {[
              { title: 'Product', links: [{ label: 'Features', to: '/#features' }, { label: 'How it works', to: '/#how-it-works' }, { label: 'Get started', to: '/#cta' }] },
              { title: 'Account', links: [{ label: 'Sign in', to: '/signin' }, { label: 'Sign up', to: '/signup' }] },
              { title: 'Support', links: [{ label: 'Privacy', to: '/privacy' }, { label: 'Terms', to: '/terms' }, { label: 'support@verifix.ai', href: 'mailto:support@verifix.ai' }] }
            ].map((section, idx) => (
                <div key={idx} className="min-w-0 wrap-anywhere max-sm:last:col-span-2">
                  <div className="text-sm font-semibold text-(--white)">{section.title}</div>
                  <div className="mt-2 sm:mt-3 sm:space-y-2 text-sm text-(--gray) max-sm:*:py-1.5">
                    {section.links.map((link, i) =>
                      link.to ? (
                        <Link key={i} to={link.to} className="block hover:text-(--white) transition">{link.label}</Link>
                      ) : (
                        <a key={i} href={link.href} className="block hover:text-(--white) transition">{link.label}</a>
                      )
                    )}
                  </div>
                </div>
            ))}
          </div>
        </div>

        <div className="pt-10 flex items-center justify-center text-sm text-(--gray)">
          © {new Date().getFullYear()} VerifiX. All rights reserved.
        </div>
      </div>
    </footer>
  )
}

export default Footer
