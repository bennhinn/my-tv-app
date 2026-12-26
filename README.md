# My TV

A small app for Samsung TVs that run TizenBrew: clock, photo frame, colour themes and a remote tester.

## Try it on a computer
Double-click `app/index.html`. Use the arrow keys, Enter for OK and Escape for Back.

## Put it on the TV
1. Upload everything in this folder to a **public** GitHub repository, with `package.json` at the top level.
2. On the TV, open TizenBrew and go to the module manager (the box icon).
3. Choose **Add GitHub Module** and type `bennhinn/my-tv-app`.
4. Go back to the TizenBrew home screen and open **My TV**.

If TizenBrew shows an SDB error, set the TV's Host PC IP to `127.0.0.1` (Apps > 12345), then
hold the power button until the Samsung logo appears.

## Change it
- `app/config.js`: name, clock style, colours and photos
- `app/style.css`: how it looks
- `app/app.js`: what it does

Keep to older JavaScript (`var` and `function`, no `let`, `=>` or template strings), because
2017-2018 TVs cannot read newer syntax.
