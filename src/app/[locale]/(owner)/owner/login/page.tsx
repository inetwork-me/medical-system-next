import { AuthFrame } from "@/components/auth/auth-frame"
import { OwnerSignIn } from "@/components/owner/owner-sign-in"

export default function OwnerLoginPage() {
  return (
    <AuthFrame owner>
      <OwnerSignIn />
    </AuthFrame>
  )
}
