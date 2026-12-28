import Navbar from './Navbar'
import Footer from './Footer'

export default function Page({ title, action, children }) {
  return (
    <>
      <Navbar />
      <main className="page min-h-[60vh] space-y-6">
        <div className="flex justify-between gap-3 flex-wrap items-center">
          <h1 className="text-3xl sm:text-4xl tracking-tight font-black">{title}</h1>
          {action}
        </div>
        {children}
      </main>
      <Footer />
    </>
  )
}
