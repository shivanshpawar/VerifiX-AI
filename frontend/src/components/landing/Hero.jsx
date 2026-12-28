import { Sparkles } from 'lucide-react';
import ScanActions from './ScanActions';

const Hero = () => {
  return (
    <section id='hero' className='relative w-full pt-22 sm:pt-24 lg:pt-30'>
      <div className='w-full flex flex-col items-center pt-5 sm:pt-10 px-4 md:px-10 lg:px-20 xl:px-40'>

        {/* Tagline */}
        <div className='w-60 max-w-full py-2 flex justify-center items-center backdrop-blur-2xl bg-linear-to-r from-(--primary)/60 to-(--secondary)/60 rounded-full border border-(--white) gap-2 text-sm'>
          <Sparkles className='w-5 h-5 shrink-0' />
          <span>AI-Powered Verification</span>
        </div>

        {/* Main Heading */}
        <h1 className='mt-6 sm:mt-8 lg:mt-10 text-[clamp(1.375rem,8.75vw,2.25rem)] max-sm:leading-tight sm:text-5xl md:text-6xl lg:text-7xl font-bold text-center tracking-tight text-(--white)'>
          <span className='block'>Deepfakes Are Rising</span> <span className='block'>Verification Matters</span>
        </h1>

        {/* Subheading */}
        <p className="mt-4 w-[calc(100%+1rem)] text-center text-[clamp(0.875rem,4.2vw,1.125rem)] max-[340px]:tracking-tight max-[320px]:text-balance leading-snug text-(--gray) md:hidden">
          VerifiX checks photos for signs of AI generation{' '}<br className="max-[320px]:hidden" />
          and editing, then shows you what to{' '}<br className="max-[320px]:hidden" />
          verify before sharing.
        </p>
        <p className='hidden md:block mt-5 text-base lg:mt-10 lg:text-xl text-center text-balance text-(--gray) px-5 leading-tight'>
          <span className='md:block'>VerifiX is a web platform detecting deepfake images using multi-model AI, </span>
          <span className='md:block'>examining visual inconsistencies and helping users verify authenticity </span>
          <span className='md:block'>before trusting or sharing digital media.</span>
        </p>

        {/* Call-to-Action Buttons */}
        <ScanActions />

      </div>
    </section>
  )
}

export default Hero
