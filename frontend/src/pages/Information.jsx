import { Link } from 'react-router-dom'
import Page from '../components/layout/Page'

export default function Information({ privacy }) {
  return (
    <Page title={privacy ? 'How VerifiX handles your data' : 'Terms of use'}>
      <article className="glass rounded-2xl p-5 sm:p-6 space-y-5 max-w-6xl leading-relaxed text-(--white)/80">
        {privacy ? <>
          <p>VerifiX processes your image in memory. For a new detection, we send the original file, including any embedded information, to an external image analysis service. A separate AI service may receive the verdict, check categories and scores to explain the result. That request excludes your image, filename, title and account details.</p>
          <p>We keep an image fingerprint and the result in a shared cache to avoid repeat work. New cache entries expire after seven days by default. The providers control retention on their own systems.</p>
          <p>A temporary scan receipt lets this page retrieve the result if the connection drops. It expires within nine minutes. For guests it holds the result. For members it points to the saved report. Keep this page open until your scan finishes.</p>
          <p>Account records include your name, email and password hash. Signed-in scans save a smaller preview, title, fingerprint and result in your history until you delete them. File checks record the format, dimensions, frame count and whether EXIF metadata is present. The report leaves out the contents of that metadata. Deleting an entry removes it from your history. Shared cache entries expire separately.</p>
          <p>Session cookies keep you signed in. This tab remembers the expiry time so it can sign you out automatically. If cookies are blocked, the temporary session lasts up to an hour and ends when you reload or close the tab. We use a cookie and a network identifier derived from your IP address to limit free scans for 24 hours. People sharing a network may share the same trial.</p>
        </> : <>
          <p>Upload only images you have permission to share with VerifiX and its analysis providers. Avoid sensitive personal images. Review <Link className="text-(--primary)" to="/privacy">how scans are processed</Link> before submitting.</p>
          <p>Detection can miss edits or flag unaltered images. AI explanations can contain mistakes. Check the original source before relying on a result or making claims about someone.</p>
          <p>Respect other people’s privacy, the free scan limit and account limits. Keep your credentials private.</p>
        </>}
        <Link className="btn" to="/scan">Return to scan</Link>
      </article>
    </Page>
  )
}
