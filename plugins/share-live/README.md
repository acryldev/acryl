# @acryldev/share-live

Shares a running ACRYL app at a `webboxes.ai` address. The app's own plugin owns the share: the key file in the app's home
(`share-live.json`, mode 0600), the approval request and poll, the visitor listener (`ctx.sharedApp`) and the tunnel from `@acryldev/share`. Control Center
only draws its state and calls it through the app's door (the operator route `POST /api/acryl-door/share-live`, not a verb).

The listener starts only on an explicit share, serves only app-owned routes, and gets the public address as its `origin`. The tunnel dials that listener's
port, never the app's normal port. Disposal (the app or the plugin closing) stops both; a stopped or offline share starts again with the saved key and no
new approval.

The Share live switch is the web app's own: while it is off every share call answers 404 and the plugin says it is not available. A share that is approving,
starting, live or offline stays shown, and Stop closes the tunnel and the visitor listener on this computer even when webboxes.ai does not answer (the status
then says `stopUnconfirmed`: the address is closed from here, and the web app was not told).
