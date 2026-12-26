# My TV

A small app for Samsung TVs that run TizenBrew: Kenyan radio, clock, photo frame, colour
themes and a remote tester.

## Try it on a computer
Double-click `app/index.html`. Use the arrow keys, Enter for OK and Escape for Back.

## Put it on the TV
1. Upload everything in this folder to a **public** GitHub repository, with `package.json` at the top level.
2. On the TV, open TizenBrew and go to the module manager (the box icon).
3. If **My TV** is already in the list, press OK on it to remove the old version.
4. Choose **Add GitHub Module** and type `bennhinn/my-tv-app@55dc2d2`.
5. Go back to the TizenBrew home screen. The app should say **My TV (1.2.0)**. Open it.

The part after `@` is the version: the short code GitHub shows beside each change. Always include it.
Without it, the TV can get a mix of old and new files for up to 12 hours after a change.

If TizenBrew shows an SDB error, set the TV's Host PC IP to `127.0.0.1` (Apps > 12345), then
hold the power button until the Samsung logo appears.

## Radio
- **Up / Down**: move through the stations
- **OK**: play the highlighted station, or stop it if it is on
- **Left / Right**: play the station before or after
- **Back**: go to the home screen and keep the radio playing behind the clock or photos
- **Channel up / down**: switch stations from any screen

The radio is light from 6 in the morning and dark from 6 in the evening, by the TV's clock.

The station list comes live from [Radio Browser](https://www.radio-browser.info), a free community
directory. The display shows a station's Nairobi frequency, or a short name if it isn't known.
The sound comes over the internet, so the frequency is only a label.

## Change it
- `app/config.js`: name, clock style, colours, photos, and a light or dark radio
- `app/stations.js`: which radio stations come first, their frequencies, and which are hidden
- `app/radio.js`: the radio player
- `app/style.css`: how it looks
- `app/radio/`: the pictures of the radio
- `app/app.js`: what it does

Keep to older JavaScript (`var` and `function`, no `let`, `=>` or template strings), because
2017-2018 TVs cannot read newer syntax.

The lettering is [Outfit](https://github.com/Outfitio/Outfit-Fonts), free to use under the licence in
`app/fonts/OFL.txt`.
