# Manage your account and secrets

Sign in to the admin portal and open **Settings**.

## Change your password

Under **Change password**, enter your **Current password** and **New password**, then click **Change password**. Use 6 to 128 characters on a single line. Spaces are allowed. Your current session stays active and your other sessions are signed out.

## Set up an authenticator and save your recovery code

1. Under **Authenticator app**, click **Set up authenticator**.
2. Scan the QR code with your authenticator app or a password manager that supports verification codes. You can also enter the **Setup key** by hand.
3. Enter the current six-digit code from the app and click **Verify and enable**.
4. Click **Show recovery code** and save the code somewhere safe. When you sign in with a password, you'll also need a code from your authenticator. If you lose access to the app, click **Use a recovery code** on the sign-in page. Signing in with it replaces the code. Open **Settings** to view and save the replacement.

To issue a new code at any time, click **Replace recovery code** and save the replacement. The previous code stops working immediately. To turn off two-step verification, click **Disable authenticator**, enter the current six-digit code and confirm.

## Add a passkey

Under **Passkeys**, click **Add passkey** and follow your browser's or password manager's prompts. The portal names the passkey automatically. Click **Rename** to change its display name, or **Remove** to revoke the passkey.

Next time, you can choose **Sign in with a passkey** on the sign-in page. Use the portal's HTTPS domain in production. For local development, use `localhost`.

## Reset the Hexo build secret

To replace the secret Hexo uses to fetch links, find **Build secret**, click **Reset**, then click **Confirm reset**. The previous secret stops working immediately.

The portal displays the new secret. Click **Copy**. Before the next build, save the new value as `BLOGROLL_BUILD_SECRET` in the Hexo build environment. If you build both locally and on a hosting platform, update the value in both places. Keep the value out of theme configuration, your repository and published files. See [Connect your NexT blog](connect.md) for setup details.
