import { useState } from 'react'
import { Eye, EyeClosed, Undo2 } from 'lucide-react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import halfFaceScan from '../assets/images/SideImg-1800.avif'
import halfFaceSmall from '../assets/images/SideImg-900.avif'
import { messageFor } from '../lib/api'
import { useAuth } from '../context/AuthContext'

export default function AuthForm({ register = false }) {
  const { authenticate, isAuthenticated } = useAuth()
  const { state } = useLocation()
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const from = state?.from
  const destination = typeof from === 'string' && /^\/(dashboard|history(\/[a-f0-9]{24})?|scan)$/i.test(from)
    ? from : '/scan'
  if (isAuthenticated) return <Navigate to={destination} replace />

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const payload = { email: fields.get('email').trim(), password: fields.get('password') }
    if (register) {
      if (!payload.password.trim() || [...payload.password].length < 12 ||
          new TextEncoder().encode(payload.password).length > 72) {
        return setError('Use at least 12 characters and at most 72 UTF-8 bytes for your password.')
      }
      payload.fullName = { firstName: fields.get('firstName').trim(), lastName: fields.get('lastName').trim() }
    }
    setBusy(true)
    setError('')
    try {
      await authenticate(register ? '/auth/register' : '/auth/login', payload)
    } catch (error) {
      setError(error.response?.data?.code === 'UNAUTHORIZED'
        ? 'Your session could not be verified. Please sign in again.' : messageFor(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='w-full min-h-screen flex flex-col justify-center items-center gap-5 p-5 sm:p-20 lg:p-5'>

      {/* Image */}
      <div className='w-full grid lg:grid-cols-2 lg:min-h-156 gap-5 rounded-2xl glass p-5 max-w-5xl'>
        <div className='relative w-full aspect-75/56 lg:aspect-auto glass overflow-hidden rounded-2xl'>
          <img className='absolute inset-0 size-full object-cover' width="1800" height="1344"
            srcSet={halfFaceSmall + ' 900w, ' + halfFaceScan + ' 1800w'}
            sizes="(min-width: 1024px) 800px, (min-width: 640px) calc(100vw - 202px), calc(100vw - 82px)"
            decoding="async" src={halfFaceScan} alt="" />
          <div className="absolute inset-0
              bg-black/90
              mask-[radial-gradient(circle,transparent_10%,black_100%)]
              pointer-events-none">
          </div>
        </div>

        {/* Form */}
        <div className='min-w-0 flex items-center sm:py-5 lg:py-3'>
          <div className='w-full flex flex-col gap-5'>

            {/* Back button */}
            <div>
              <Link to='/' className='inline-flex items-center gap-3 text-sm text-(--gray) hover:text-white transition-all'>
                <Undo2 className='glass p-1 rounded-full w-8 h-8' />
                Back to home
              </Link>
            </div>

            {/* Form heading */}
            <div className='w-full flex flex-col items-center justify-center'>
              <h1 className='text-3xl font-bold text-center'>{register ? <>Create Verifi<span className="logo">X</span> account</> : <>Welcome Back to Verifi<span className="logo">X</span></>}</h1>
              <p className='mt-1 text-(--gray) text-center'>{register ? 'Join VerifiX to check images for manipulation.'
                : state?.expired ? 'Your session ended. Sign in again to continue.' : 'Sign in to verify images and detect deepfakes.'}</p>
            </div>

            {/* Form fields */}
            <form onSubmit={submit} className='space-y-5'>

              {/* Full name */}
              {register && <fieldset className="space-y-2 min-w-0">
                <legend className="text-sm text-(--gray)">Full Name</legend>
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2'>
                  <input
                    className='w-full p-3 glass rounded-lg border'
                    type="text"
                    name="firstName" aria-label="First name" maxLength={80}
                    placeholder="First name"
                    autoComplete='given-name'
                    required
                  />

                  <input
                    type="text"
                    className='w-full p-3 glass rounded-lg border'
                    name="lastName" aria-label="Last name" maxLength={80}
                    placeholder='Last name'
                    autoComplete='family-name'
                    required
                  />
                </div>
              </fieldset>}

              {/* Email */}
              <div className='space-y-2'>
                <label className="text-sm text-(--gray)" htmlFor="email">Email</label>
                <input
                  className='w-full p-3 glass rounded-lg border mt-2'
                  type="email"
                  id="email" name="email" maxLength={254}
                  placeholder='eg.john@gmail.com'
                  autoComplete='email'
                  required
                />
              </div>

              {/* Password */}
              <div className='space-y-1'>
                <label className="text-sm text-(--gray)" htmlFor="password">Password</label>
                <div className='relative'>
                  <input
                    className='w-full p-3 pr-12 glass rounded-lg border mt-2'
                    type={visible ? 'text' : 'password'}
                    id="password" name="password"
                    placeholder={register ? 'At least 12 characters' : 'Enter your password'}
                    autoComplete={register ? 'new-password' : 'current-password'}
                    required
                  />
                  <button
                    type='button'
                    onClick={() => setVisible(!visible)} aria-label="Show password" aria-pressed={visible}
                    className='absolute right-0 top-2 bottom-0 w-12 flex justify-center items-center text-sm text-(--gray)'
                  >
                    {visible ? <Eye /> : <EyeClosed />}
                  </button>
                </div>

                {/* error */}
                {error ? (
                  <p role="alert" className='text-sm text-(--danger)'>{error}</p>
                ) : null}

              </div>

              {/* Submit */}
              <button
                type='submit'
                disabled={busy}
                className='w-full p-3 rounded-lg font-semibold bg-linear-to-t from-(--primary)/80 to-(--secondary)/80 text-lg hover:bg-(--primary) transition-all cursor-pointer'
              >
                {register ? (busy ? 'Creating…' : 'Create account') : (busy ? 'Signing in…' : 'Sign In')}
              </button>

              {/* Already have an account */}
              <div className="text-center text-sm text-(--gray)">
                {register ? 'Already have an account?' : 'Don’t have an account?'}{' '}
                <Link to={register ? "/signin" : "/signup"} state={{ from: destination }} className="text-(--primary) hover:underline">
                  {register ? 'Sign in' : 'Sign up'}
                </Link>
                .
              </div>

            </form>

          </div>
        </div>
      </div>
    </div>
  )
}
