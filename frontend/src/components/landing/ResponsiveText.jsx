export default function ResponsiveText({ mobile, children }) {
  if (!mobile) return children

  return (
    <>
      <span className="md:hidden">{mobile}</span>
      <span className="hidden md:inline">{children}</span>
    </>
  )
}
