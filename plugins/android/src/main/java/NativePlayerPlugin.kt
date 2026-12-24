package org.spotidrome.nativeplayer

import android.app.Activity
import android.content.ComponentName
import android.net.Uri
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.common.util.concurrent.FutureCallback
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.io.File

@InvokeArg
class TrackArgs {
    var id: String = ""
    var url: String = ""
    var title: String = ""
    var artist: String = ""
    var album: String = ""
}

@InvokeArg
class LoadArgs {
    var tracks: Array<TrackArgs> = emptyArray()
    var startIndex: Int = 0
    var positionSeconds: Double = 0.0
    var playWhenReady: Boolean = false
    var repeat: String = "off"
}

@InvokeArg
class ConfigureArgs { var bluetoothAutoResume: Boolean = false }

@InvokeArg
class DownloadArgs {
    var url: String = ""
    var path: String = ""
    var wifiOnly: Boolean = true
}

@InvokeArg
class SeekArgs { var seconds: Double = 0.0 }

@InvokeArg
class VolumeArgs { var level: Float = 1f }

@TauriPlugin
class NativePlayerPlugin(private val activity: Activity) : Plugin(activity) {
    private val downloads = Executors.newSingleThreadExecutor()
    private var controllerFuture: ListenableFuture<MediaController>? = null

    private fun withController(invoke: Invoke, action: (MediaController) -> JSObject) {
        activity.runOnUiThread {
        val future = controllerFuture ?: MediaController.Builder(
            activity,
            SessionToken(activity, ComponentName(activity, PlaybackService::class.java)),
        ).buildAsync().also { controllerFuture = it }

        Futures.addCallback(future, object : FutureCallback<MediaController> {
            override fun onSuccess(controller: MediaController) {
                activity.runOnUiThread {
                    try { invoke.resolve(action(controller)) }
                    catch (error: Exception) { invoke.reject(error.message ?: "player command failed") }
                }
            }

            override fun onFailure(error: Throwable) {
                controllerFuture = null;
                invoke.reject(error.message ?: "could not connect to Android player")
            }
        }, ContextCompat.getMainExecutor(activity))
        }
    }

    @Command
    fun loadTrack(invoke: Invoke) {
        val args = invoke.parseArgs(LoadArgs::class.java)
        withController(invoke) { controller ->
            val items = args.tracks.map { track ->
                val uri = if (track.url.contains("://")) Uri.parse(track.url) else Uri.fromFile(File(track.url))
                MediaItem.Builder().setMediaId(track.id).setUri(uri).setMediaMetadata(
                    MediaMetadata.Builder().setTitle(track.title).setArtist(track.artist).setAlbumTitle(track.album).build()
                ).build()
            }
            PlaybackService.cancelBluetoothResume()
            controller.repeatMode = when (args.repeat) {
                "one" -> Player.REPEAT_MODE_ONE
                "all" -> Player.REPEAT_MODE_ALL
                else -> Player.REPEAT_MODE_OFF
            }
            if (items.isEmpty()) {
                controller.clearMediaItems()
            } else {
                controller.setMediaItems(items, args.startIndex.coerceIn(0, items.lastIndex), (args.positionSeconds * 1000).toLong().coerceAtLeast(0))
                controller.prepare()
                controller.playWhenReady = args.playWhenReady
            }
            JSObject()
        }
    }

    @Command fun play(invoke: Invoke) = withController(invoke) { it.play(); JSObject() }

    @Command
    fun pause(invoke: Invoke) = withController(invoke) {
        PlaybackService.cancelBluetoothResume()
        it.pause()
        JSObject()
    }

    @Command
    fun seek(invoke: Invoke) {
        val args = invoke.parseArgs(SeekArgs::class.java)
        withController(invoke) { it.seekTo((args.seconds * 1000).toLong().coerceAtLeast(0)); JSObject() }
    }

    @Command
    fun setVolume(invoke: Invoke) {
        val args = invoke.parseArgs(VolumeArgs::class.java)
        withController(invoke) { it.volume = args.level.coerceIn(0f, 1f); JSObject() }
    }

    @Command
    fun state(invoke: Invoke) = withController(invoke) { controller ->
        JSObject().apply {
            put("positionSeconds", controller.currentPosition.coerceAtLeast(0) / 1000.0)
            put("durationSeconds", controller.duration.coerceAtLeast(0) / 1000.0)
            put("isPlaying", controller.isPlaying)
            put("playWhenReady", controller.playWhenReady && controller.playbackState != Player.STATE_ENDED)
            put("mediaId", controller.currentMediaItem?.mediaId ?: "")
            put("ended", controller.playbackState == Player.STATE_ENDED)
        }
    }

    @Command
    fun configure(invoke: Invoke) {
        val args = invoke.parseArgs(ConfigureArgs::class.java)
        activity.getSharedPreferences("playback", 0).edit()
            .putBoolean("bluetoothAutoResume", args.bluetoothAutoResume).apply()
        if (!args.bluetoothAutoResume) activity.runOnUiThread { PlaybackService.cancelBluetoothResume() }
        invoke.resolve()
    }

    @Command
    fun download(invoke: Invoke) {
        val args = invoke.parseArgs(DownloadArgs::class.java)
        downloads.execute {
            val destination = File(args.path)
            val partial = File(args.path + ".part")
            var connection: HttpURLConnection? = null
            try {
                val url = URL(args.url)
                require(url.protocol == "http" || url.protocol == "https") { "Unsupported download URL" }
                val manager = activity.getSystemService(Activity.CONNECTIVITY_SERVICE) as ConnectivityManager
                // Binding this connection to Wi-Fi prevents fallback to cellular mid-download.
                val network = if (args.wifiOnly) manager.allNetworks.firstOrNull { network ->
                    manager.getNetworkCapabilities(network)?.let {
                        it.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
                        it.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
                    } == true
                } ?: error("Connect to unmetered Wi-Fi and retry the download") else null
                connection = (network?.openConnection(url) ?: url.openConnection()) as HttpURLConnection
                connection.connectTimeout = 15000
                connection.readTimeout = 30000
                require(connection.responseCode in 200..299) { "Navidrome returned HTTP ${connection.responseCode}" }
                DownloadResponsePolicy.validate(connection.contentType, Uri.parse(args.url).getQueryParameter("format") == "mp3")
                destination.parentFile?.mkdirs()
                val expected = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                val copied = connection.inputStream.use { input -> partial.outputStream().use { output -> input.copyTo(output) } }
                require(copied > 0 && (expected < 0 || copied == expected)) { "Incomplete download; retry on Wi-Fi" }
                check(partial.renameTo(destination)) { "Could not save download" }
                invoke.resolve(JSObject().apply { put("path", destination.absolutePath) })
            } catch (error: Exception) {
                partial.delete()
                invoke.reject(error.message ?: "Download failed")
            } finally {
                connection?.disconnect()
            }
        }
    }

    override fun onDestroy() {
        controllerFuture?.let(MediaController::releaseFuture)
        controllerFuture = null
        downloads.shutdown()
        super.onDestroy()
    }
}
