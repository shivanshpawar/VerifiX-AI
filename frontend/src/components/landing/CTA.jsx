import ScanActions from './ScanActions'
import ResponsiveText from './ResponsiveText'

const CTA = () => {
  return (
    <section id="cta" className="landing-section flex justify-center items-center lg:py-30 px-(--page-gutter) lg:px-0">

      <div className="flex min-w-0 flex-col justify-center items-center text-center rounded-2xl py-8 px-3 min-[360px]:px-5 sm:p-12 glass">

        <h2 className="text-2xl min-[360px]:text-3xl sm:text-4xl font-bold mb-5 tracking-tight text-balance">
          Stop Guessing. Start Verifying.
        </h2>

        <p className="text-(--gray) max-w-2xl mx-auto text-balance">
          <ResponsiveText mobile="Try one free scan per network every 24 hours. Sign up to save future reports.">
            Try one free scan per network every 24 hours without signing up. Create an account to save future reports in your scan history.
          </ResponsiveText>
        </p>

        <ScanActions />

      </div>

    </section>
  )
}

export default CTA
