import ModelBars from '../../assets/images/DashMockup.webp'
import ModelBarsSmall from '../../assets/images/DashMockup-512.webp'
import ModelBarsMedium from '../../assets/images/DashMockup-960.webp'
import ResponsiveText from './ResponsiveText'

const Solution = () => {
  return (
    <section id="solution" className="landing-section flex flex-col items-center bg-linear-to-b from-(--black) via-(--white)/20 to-(--black)">

      {/* Solution content */}
      <div className='landing-frame flex flex-col gap-4 md:gap-10 lg:gap-14 xl:gap-20 items-center'>
        <h2 className='text-center text-balance text-2xl min-[360px]:text-3xl md:text-2xl lg:text-3xl xl:text-4xl text-(--gray) font-bold'>
          <ResponsiveText mobile={<><span className="text-(--white)">Your scans</span> at a glance</>}>
            <span className='text-(--white)'>Some edits are easy to miss.</span> VerifiX checks for signs of AI generation and editing to help you assess a photo before you share it.
          </ResponsiveText>
        </h2>
        <div className='w-full'>
          <div className='w-full rounded-2xl overflow-hidden'>
            <img className='w-full' src={ModelBars}
              srcSet={ModelBarsSmall + ' 512w, ' + ModelBarsMedium + ' 960w, ' + ModelBars + ' 1536w'}
              sizes="(min-width: 1500px) 1200px, (min-width: 1180px) 80vw, (min-width: 1024px) 944px, (min-width: 640px) calc(100vw - 80px), calc(100vw - 40px)"
              loading="lazy" decoding="async" width="1536" height="1024"
              alt="VerifiX dashboard showing recent scans and a breakdown of verdicts" />
          </div>
        </div>
        <p className="max-w-sm text-center text-balance text-(--gray) md:hidden">
          Compare recent verdicts and open saved reports from your dashboard.
        </p>
        <h2 className='hidden md:block text-center text-balance md:text-2xl lg:text-3xl xl:text-4xl text-(--gray) font-bold'><span className='text-(--white)'>What led to the verdict?</span> Your report explains what the available checks found, where they disagree, and what to verify next.</h2>
      </div>

    </section>
  )
}

export default Solution
