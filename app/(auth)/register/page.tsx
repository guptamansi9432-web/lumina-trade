import AuthForm from '@/components/AuthForm'
import { register } from '../actions'
export default function Page() {
  return <AuthForm title="Create your account" subtitle="Start managing your inventory" action={register} submit="Sign up"
    fields={[{name:'full_name',label:'Full name'},{name:'email',label:'Email',type:'email'},{name:'password',label:'Password',type:'password'}]} links={[{href:'/login',label:'Have an account? Log in'}]} />
}
