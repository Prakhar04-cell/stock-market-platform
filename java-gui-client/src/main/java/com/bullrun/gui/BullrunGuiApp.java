package com.bullrun.gui;

import com.bullrun.gui.client.ApiClient;
import com.bullrun.gui.view.DashboardView;
import javafx.application.Application;
import javafx.scene.Scene;
import javafx.stage.Stage;

/**
 * Main JavaFX Application entry point for BullRun Desktop GUI Client.
 * Reads backend microservice URL from JVM property {@code bullrun.api.url}
 * or environment variable {@code BULLRUN_JAVA_API_URL}.
 */
public class BullrunGuiApp extends Application {

    public static final String APP_TITLE = "BullRun — JavaFX Paper Trading Desktop Terminal";
    public static final String DEFAULT_API_URL = "http://localhost:8081";

    @Override
    public void start(Stage primaryStage) {
        String configuredUrl = System.getProperty(
            "bullrun.api.url",
            System.getenv("BULLRUN_JAVA_API_URL") != null
                ? System.getenv("BULLRUN_JAVA_API_URL")
                : DEFAULT_API_URL
        );

        ApiClient apiClient = new ApiClient(configuredUrl);
        DashboardView dashboardView = new DashboardView(apiClient);

        Scene scene = new Scene(dashboardView, 1180, 760);
        primaryStage.setTitle(APP_TITLE);
        primaryStage.setMinWidth(960);
        primaryStage.setMinHeight(640);
        primaryStage.setScene(scene);
        primaryStage.show();
    }

    public static void main(String[] args) {
        launch(args);
    }
}
