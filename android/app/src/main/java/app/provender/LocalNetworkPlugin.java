package app.provender;

import android.os.Build;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "LocalNetwork",
    permissions = @Permission(alias = "lan", strings = { "android.permission.ACCESS_LOCAL_NETWORK" })
)
public class LocalNetworkPlugin extends Plugin {
    @PluginMethod
    public void ensureAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT < 37 || getPermissionState("lan") == PermissionState.GRANTED) {
            call.resolve();
        } else {
            requestPermissionForAlias("lan", call, "afterRequest");
        }
    }

    @PermissionCallback
    private void afterRequest(PluginCall call) {
        if (getPermissionState("lan") == PermissionState.GRANTED) {
            call.resolve();
        } else {
            call.reject("Local network access denied");
        }
    }
}
