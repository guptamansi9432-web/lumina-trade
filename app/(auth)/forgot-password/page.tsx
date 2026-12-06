import AuthForm from '@/components/AuthForm'
import { forgotPassword } from '../actions'
export default function Page() {
  return <AuthForm title="Forgot password" subtitle="We'll email you a reset link" action={forgotPassword} submit="Send link"
    fields={[{name:'email',label:'Email',type:'email'}]} links={[{href:'/login',label:'Back to login'}]} />
}
