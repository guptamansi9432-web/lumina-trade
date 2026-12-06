import AuthForm from '@/components/AuthForm'
import { login } from '../actions'
export default function Page() {
  return <AuthForm title="Welcome back" subtitle="Log in to LuminaTrade" action={login} submit="Log in"
    fields={[{name:'email',label:'Email',type:'email'},{name:'password',label:'Password',type:'password'}]} links={[{href:'/register',label:'Create account'},{href:'/forgot-password',label:'Forgot password?'}]} />
}
