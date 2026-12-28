import Hero from '../components/landing/Hero';
import Navbar from './../components/layout/Navbar';
import Features from './../components/landing/Features';
import Trust from './../components/landing/Trust';
import CTA from './../components/landing/CTA';
import Footer from './../components/layout/Footer';
import Problem from './../components/landing/Problem';
import Process from '../components/landing/Process';
import Solution from '../components/landing/Solution';

const Landing = () => {
  return (
    <div className="relative bg-(--black) text-(--white) min-h-screen sm:[--page-gutter:2.5rem]">
      {/* Navbar */}
      <Navbar />

      <main>
        <Hero />
        <Problem />
        <Solution />
        <Features />
        <Process />
        <Trust />
        <CTA />
      </main>

      {/* Footer */}
      <Footer />

    </div>
  )
}

export default Landing
