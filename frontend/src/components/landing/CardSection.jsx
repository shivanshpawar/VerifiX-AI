import ResponsiveText from './ResponsiveText'

export default function CardSection({ id, heading, description, cards }) {
  return (
    <section id={id} className="landing-section flex flex-col justify-center items-center">
      <div className="landing-frame">
        <div className="text-center mb-5 md:mb-10">
          <h2 className="text-2xl min-[360px]:text-3xl lg:text-4xl font-bold text-balance">{heading}</h2>
          <p className="mt-3 md:mt-4 text-(--gray) max-w-2xl mx-auto text-balance">{description}</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3 md:gap-x-5 xl:gap-x-10">
          {cards.map(({ icon: Icon, title, mobileTitle, copy, summary }) => (
            <article key={title} className="grid min-w-0 max-md:grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 md:gap-y-3 md:row-span-3 md:grid-rows-subgrid glass p-4 sm:p-5 lg:p-6 rounded-2xl md:hover:scale-102 transition-transform">
              <span className="inline-flex justify-self-start max-md:row-span-2 max-md:self-center p-2.5 md:p-3 text-(--primary) bg-(--primary)/10 border border-(--primary) rounded-xl">
                <Icon aria-hidden="true" className="size-5 md:size-6" />
              </span>
              <h3 className="text-base md:text-lg lg:text-xl font-semibold text-balance">
                <ResponsiveText mobile={mobileTitle}>{title}</ResponsiveText>
              </h3>
              <p className="text-(--gray) text-sm leading-snug md:leading-relaxed text-pretty">
                <ResponsiveText mobile={summary}>{copy}</ResponsiveText>
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
