import HeroScanner from './HeroScanner'
import ResponsiveText from './ResponsiveText'
import FIV from '../../assets/svgs/FIV.svg'
import MMV from '../../assets/svgs/MMV.svg'
import CRV from '../../assets/svgs/CRV.svg'
import SFSV from '../../assets/svgs/SFSV.svg'

const Problem = () => {
    const problems = [
        {
            title: 'Fake Profiles', icon: FIV,
            summary: 'A stranger can use a friend’s photo.',
            description: 'A stranger can use a familiar face to gain your trust.',
        },
        {
            title: 'Misleading Images', icon: MMV,
            summary: 'A small edit can change the story.',
            description: 'An altered photo can make a false story look credible.',
        },
        {
            title: 'Workplace Scams', icon: CRV,
            summary: 'Scammers can pose as your boss.',
            description: 'A fake manager profile can make a payment request look legitimate.',
        },
        {
            title: 'Face Swaps', icon: SFSV,
            summary: 'A swap can fake who was there.',
            description: 'Someone’s face can appear in a photo without their consent.',
        },
    ];

    return (
        <section id="problem" className="landing-section relative pt-9 md:pt-16 lg:pt-25 px-(--page-gutter) lg:px-5 flex justify-center items-center">
            {/* Wrapper for the problem content */}
            <div className='w-full max-w-156 lg:max-w-272 p-3 min-[360px]:p-4 sm:p-5 flex flex-col-reverse lg:flex-row justify-between items-center gap-5 rounded-2xl glass'>

                {/* Problem content */}
                <div className='w-full min-w-0 lg:flex-1 flex flex-col justify-center items-center gap-4 sm:gap-5'>

                    {/* Problem heading */}
                    <h2 className="text-2xl min-[360px]:text-3xl lg:text-4xl font-bold text-center text-balance">How Deepfakes Can Mislead</h2>

                    {/* Problem description */}
                    <p className='max-w-lg text-center max-md:text-balance md:text-pretty text-(--gray) leading-snug lg:leading-tight'>
                        <ResponsiveText mobile="An edited photo can put someone at an event they never attended.">
                            We often take a photo as proof that someone was there or that an event took place. A convincing edit can change that story.
                        </ResponsiveText>
                    </p>

                    {/* Problem cards */}
                    <div className='grid w-full grid-cols-2 gap-x-2 gap-y-5 max-w-sm py-2 md:max-w-xl md:gap-5 md:py-5'>
                        {problems.map(problem => (
                            <div key={problem.title} className='flex flex-col items-center gap-2 md:flex-row md:p-2 md:gap-3 xl:gap-5'>
                                <img src={problem.icon} alt="" width="40" height="40" className="size-8 shrink-0 md:size-10" />
                                <div className='min-w-0 flex-1 max-md:text-center max-md:text-balance'>
                                    <h3 className='text-sm min-[375px]:text-base font-semibold'>{problem.title}</h3>
                                    <p className='max-md:mt-1 text-(--gray) text-sm leading-snug md:leading-tight'>
                                        <ResponsiveText mobile={problem.summary}>{problem.description}</ResponsiveText>
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>

                </div>

                {/* Problem image */}
                <HeroScanner />

            </div>
        </section>
    )
}

export default Problem
