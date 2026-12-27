# Donghua Tamil • Google Drive episode quality

Target repository [ydmahendhra/video-sl7](https://github.com/ydmahendhra/video-sl7).
Based on the uploaded GitHub archive for commit `51b0e288935be5cf5cd332b4a4ff03c0ad5f347a`.
This change applies to Drive **episodes**. It does not replace Rumble, YouTube or the movie player.

## Publish the patch from your existing checkout

Keep the patch outside your checkout. In the correct clean checkout, check the remote and review changes before pushing. The patch already contains this guide. The full ZIP is a second copy of the same changes. Use one method only.

```sh
git remote get-url origin
git status --short
git switch main
git pull --ff-only origin main
git apply --check ../video-sl7-drive.patch
git apply --index ../video-sl7-drive.patch
git diff --cached --stat
npm ci --prefix client
npm ci --prefix server
npm run build
node --test server/test/drive-variants.test.js server/test/drive-routes.test.js
git commit -m "Enable Drive episode quality selection and optional conversion worker"
git push origin main
```

Stop for unrelated local changes, a different repository, a failed patch check or a failed build. Never force push. If the default branch is protected, use a feature branch and pull request. Confirm that the Vercel project connected to www.donghuatamil.site deploys this commit.

## Use a single Drive link

1. Keep your existing Vercel server credentials. Install Node 20+, FFmpeg and ffprobe on a separate trusted machine with enough temporary disk space for a master and one conversion. The worker uses the same server environment and MongoDB database names as the deployed backend. Set values privately in server/.env or the worker environment. Never commit credentials.
2. Provide MONGODB_ADMIN_URI and MONGODB_USER_URI (or your existing MONGODB_URI). Use the same Drive OAuth or service-account setup as server/utils/googleDrive.js. Provide read access to the master and write access to a private output folder via GOOGLE_DRIVE_FOLDER_VIDEOS. Use the same Drive identity as playback or share the output folder with it. Check available storage.
3. Run the following from the project root on that machine. Keep the process alive for automatic conversion. Without --watch it processes one queued episode and exits. No worker runs automatically on a Vercel deployment.

```sh
npm ci --prefix server
node server/scripts/drive-worker.js --watch
```

4. In Admin → Episodes, edit a Drive episode, enter the master link, check **Queue missing versions on save**, and save. Existing episodes remain unchanged until queued. The worker polls every 30 seconds. Refresh the episode list to see queued, running, ready or failed. A stopped worker's lease expires after ten minutes. Requeue failed jobs after fixing credentials, quota or codecs.
5. Reopen the watch page when ready. The settings below the video show real decoded dimensions and available versions. The Original option always plays the master. A single file with no generated or manual versions will show only Original. Video playback uses the existing site server and consumes its bandwidth.

## Use separate files without a worker

Leave the queue box clear. Enter the original Drive URL plus optional versions in the same episode form. Use unique accessible files with the same edit, audio timing and correctly labelled resolution. Saving a replacement master clears the previous versions from the form. This does not delete any Drive file.

## Playback and storage

The worker expects trusted, landscape, square-pixel MP4 masters. It encodes H.264/AAC at widths 640, 1280 and 1920 when smaller than the master. The menu uses the conventional 360p, 720p and 1080p tiers. The separate dimension readout reports actual pixels. A 1920 × 800 original stays Original and produces 1280 × 534 and 640 × 266. No upscaling or duplicate full-size files. 480p is available manually. Additional files consume Drive storage. MongoDB stores references and job state only. Old and orphaned uploads are never automatically deleted.

## Verify

Use TEST_FFMPEG=1 with the test command above to enable the generated clip test. It uses mock storage and needs FFmpeg and ffprobe. Verify live playback on a phone with an authorized test episode, including a seek, quality switch during playback and pause, speed, orientation, premium access and returning after a pre-roll. Native fullscreen may hide the external quality menu until you return to the page. Check a Rumble and a YouTube episode before rollout.
