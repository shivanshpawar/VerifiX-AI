import scanImg from '../../assets/images/HeroScanImg.avif'
import scanSmall from '../../assets/images/HeroScanImg-528.avif'


const HeroScanner = () => {
  return (
    <div className='relative w-full max-w-xs sm:max-w-md lg:w-[43%] shrink-0 p-3 sm:p-5 flex justify-center items-center glass rounded-2xl'>
      {/* Wrapper for the scan image */}
      <div className='relative image-wrapper flex justify-center items-center overflow-hidden w-full rounded-2xl glass'>
        {/* Grid Overlay */}
        <div className="grid-overlay"></div>
        <div className="scan-line"></div>
        <div className="scan-points absolute z-30"></div>

        {/* Scan Image */}
        <img
          className='block w-full h-auto border border-(--primary)/60 glass rounded-2xl drop-shadow-3xl'
          width="1056" height="1124"
          src={scanImg}
          srcSet={scanSmall + ' 528w, ' + scanImg + ' 1056w'}
          sizes="(min-width: 640px) 404px, (min-width: 400px) 292px, calc(100vw - 100px)"
          fetchPriority="high" decoding="async"
          alt="Illustration of an image scan"
        />

      </div>
    </div>
  )
}

export default HeroScanner
