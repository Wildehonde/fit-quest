# Sign-in emails for friends (Brevo, free)

Supabase's built-in email only reaches members of the Supabase project and only
a few emails an hour. Friends need a real sender. Brevo's free plan sends up to
300 emails a day, which is plenty.

You need a domain you own (for example `yourname.com`), because Gmail and
Outlook reject sign-in mail sent "from" a free address through another service.

## A. Brevo

1. Go to brevo.com, click **Sign up free**, and create an account.
2. In the left menu click **Senders, Domains & Dedicated IPs**, then **Domains**,
   then **Add a domain**. Type your domain and follow the screen: it shows DNS
   records (SPF, DKIM, DMARC). Add each one at the company where you bought the
   domain, then click **Verify** in Brevo. This can take up to an hour.
3. Still in **Senders, Domains & Dedicated IPs**, click **Senders**, then
   **Add a sender**. Name: `Fit Quest`. Email: `no-reply@<your domain>`. Save.
4. Click the gear icon (**Settings**) at the bottom left, then **SMTP & API**.
   On the **SMTP** tab click **Generate a new SMTP key**, name it `supabase`,
   and copy the key. Also note the **Login** shown on that page.

## B. Supabase

1. Open your project at supabase.com. In the left menu click **Authentication**,
   then **Emails**, then the **SMTP Settings** tab.
2. Switch on **Enable custom SMTP** and fill in:
   - Sender email: `no-reply@<your domain>`
   - Sender name: `Fit Quest`
   - Host: `smtp-relay.brevo.com`
   - Port: `587`
   - Username: the Login from step A4
   - Password: the SMTP key from step A4
   - Minimum interval: leave as it is
3. Click **Save changes**.
4. In the left menu click **Authentication**, then **URL Configuration**. Under
   **Redirect URLs** click **Add URL**, paste
   `https://wildehonde.github.io/fit-quest/**` and save. This lets an invite
   link survive the sign-in email.
5. Test: open the app in a private window, enter an email that is not on the
   Supabase team, and check the sign-in email arrives.
