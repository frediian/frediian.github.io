// Private service binding only. The public fetch handler remains unchanged.
import { WorkerEntrypoint } from 'cloudflare:workers'
import { contactHref, sendCv, sendInquiry } from './delivery.mjs'
export { default } from './index.js'

export class CvContact extends WorkerEntrypoint {
  contactHref(channel) { return contactHref(this.env,channel) }
  sendCv(recipient,profile,files) { return sendCv(this.env,recipient,profile,files) }
  sendInquiry(intent,message,replyTo) { return sendInquiry(this.env,intent,message,replyTo) }
}
