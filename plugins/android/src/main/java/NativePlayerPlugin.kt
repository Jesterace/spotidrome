package org.spotidrome.nativeplayer

import android.app.Activity
import android.content.ComponentName
import android.net.Uri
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
class LoadArgs {
    lateinit var url: String
    var title: String = ""
    var artist: String = ""
    var album: String = ""
}

@InvokeArg
class SeekArgs { var seconds: Double = 0.0 }

@InvokeArg
class VolumeArgs { var level: Float = 1f }

@TauriPlugin
class NativePlayerPlugin(private val activity: Activity) : Plugin(activity) {
    private var controllerFuture: ListenableFuture<MediaController>? = null

    private fun withController(invoke: Invoke, action: (MediaController) -> JSObject) {
        val future = controllerFuture ?: MediaController.Builder(
            activity,
            SessionToken(activity, ComponentName(activity, PlaybackService::class.java)),
        ).buildAsync().also { controllerFuture = it }

        Futures.addCallback(future, object : FutureCallback<MediaController> {
            override fun onSuccess(controller: MediaController?) {
                if (controller == null) {
                    invoke.reject("Android player returned no controller")
                    return
                }
                activity.runOnUiThread {
                    try { invoke.resolve(action(controller)) }
                    catch (error: Exception) { invoke.reject(error.message ?: "player command failed") }
                }
            }

            override fun onFailure(error: Throwable) {
                invoke.reject(error.message ?: "could not connect to Android player")
            }
        }, activity.mainExecutor)
    }

    @Command
    fun loadTrack(invoke: Invoke) {
        val args = invoke.parseArgs(LoadArgs::class.java)
        withController(invoke) { controller ->
            val uri = if (args.url.contains("://")) Uri.parse(args.url) else Uri.fromFile(File(args.url))
            val metadata = MediaMetadata.Builder()
                .setTitle(args.title)
                .setArtist(args.artist)
                .setAlbumTitle(args.album)
                .build()
            controller.setMediaItem(MediaItem.Builder().setUri(uri).setMediaMetadata(metadata).build())
            controller.prepare()
            controller.play()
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
            put("ended", controller.playbackState == Player.STATE_ENDED)
        }
    }

    override fun onDestroy() {
        controllerFuture?.let(MediaController::releaseFuture)
        controllerFuture = null
        super.onDestroy()
    }
}
