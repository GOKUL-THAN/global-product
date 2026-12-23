import { PublicForm } from '../public-card';
export default function P() { return <PublicForm title="Reset your password" endpoint="/auth/forgot-password" submit="Send reset link" done="If the account exists, a reset email has been sent." intro="Enter your account email and we will send reset instructions." fields={[{ name: 'email', label: 'Email', type: 'email' }]} />; }
