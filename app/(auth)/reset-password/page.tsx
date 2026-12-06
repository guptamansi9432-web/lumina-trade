import AuthForm from '@/components/AuthForm'
import { resetPassword } from '../actions'
export default function Page() {
  return <AuthForm title="Set a new password" subtitle="" action={resetPassword} submit="Update password"
    fields={[{name:'password',label:'New password',type:'password'},{name:'confirm',label:'Confirm password',type:'password'}]} links={[]} />
}
