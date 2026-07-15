import React from "react";
import { useTheme } from "../../context/ThemeContext";

interface Props {
  assets: any[];
  selectedAssetId: string | null;
  setSelectedAssetId: (id: string) => void;

  nodeHealthList: any[];

  jammerLifecycleByAssetId: Record<string, string>;
  jammerTreeControlByAssetId: Record<string, any>;
  setJammerTreeControlField: any;
  handleJammerToggle: any;
}

export default function AssetDetailsPanel({
  assets,
  selectedAssetId,
  setSelectedAssetId,
  nodeHealthList,
}: Props) {
  const selectedAsset =
    assets.find((a) => a.id === selectedAssetId) ?? assets[0];

  if (!assets.length) {
    return (
      <div
        style={{
          width: 380,
          background: "#081421",
          border: "1px solid rgba(56,189,248,.2)",
          borderRadius: 16,
          color: "#94a3b8",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          padding: 20,
        }}
      >
        No Assets Found
      </div>
    );
  }

  const nodeHealth = nodeHealthList.find(
    (n) =>
      n.source_node === selectedAsset?.name ||
      n.source_node?.toLowerCase().includes(selectedAsset?.name?.toLowerCase()),
  );

  return (
  <div
    style={{
      width: 360,
      height: "100%",
      display: "flex",
      flexDirection: "column",

      background: "var(--panel-bg)",

      backdropFilter: "blur(25px)",
      WebkitBackdropFilter: "blur(25px)",

      borderLeft: "1px solid var(--panel-border)",

      fontFamily: "Inter,system-ui,sans-serif",

      color: "var(--text-primary)",

      boxShadow: "var(--glass-shadow)",

      overflow: "hidden",

      transition: "all .3s ease",
    }}
  >


    {/* ================= HEADER ================= */}

    <div
      style={{
        padding: "18px",

        background:
          "linear-gradient(135deg,rgba(14,165,233,.35),rgba(15,23,42,.75))",

        backdropFilter: "blur(20px)",

        borderBottom:
          "1px solid var(--panel-border)",
      }}
    >

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >

        <div>

          <div
            style={{
              fontSize: 18,
              fontWeight: 900,
              color: "var(--accent)",
            }}
          >
            Asset Details
          </div>


          <div
            style={{
              fontSize: 12,
              marginTop: 5,
              color: "var(--text-secondary)",
            }}
          >
            Tracking {assets.length} Assets
          </div>

        </div>



        <div
          style={{
            padding: "5px 12px",

            borderRadius: 30,

            fontSize: 11,

            fontWeight: 800,

            background:
              "rgba(34,197,94,.18)",

            border:
              "1px solid rgba(34,197,94,.35)",

            color: "#22c55e",
          }}
        >
          ONLINE
        </div>


      </div>

    </div>





    {/* ================= ASSET LIST ================= */}


    <div
      style={{
        padding: "16px",

        borderBottom:
          "1px solid var(--panel-border)",
      }}
    >


      <div
        style={{
          fontSize: 11,

          fontWeight: 900,

          letterSpacing: 1,

          color:
            "var(--text-secondary)",

          marginBottom: 12,
        }}
      >
        ASSETS
      </div>




      <div
        style={{
          display: "flex",

          flexDirection: "column",

          gap: 10,

          maxHeight: 230,

          overflowY: "auto",

          scrollbarWidth: "none",
        }}
      >


        {assets.map((asset) => {


          const active =
            asset.id === selectedAsset?.id;



          return (

            <div
              key={asset.id}

              onClick={() =>
                setSelectedAssetId(asset.id)
              }


              style={{
                padding: "13px 14px",

                borderRadius: 16,

                cursor: "pointer",

                display: "flex",

                alignItems: "center",

                justifyContent: "space-between",



                background:

                  active

                    ?

                    "linear-gradient(135deg,rgba(14,165,233,.75),rgba(15,23,42,.85))"

                    :

                    "var(--card-bg)",




                border:
                  "1px solid var(--panel-border)",



                backdropFilter:
                  "blur(15px)",



                boxShadow:

                  active

                    ?

                    "0 10px 30px rgba(14,165,233,.25)"

                    :

                    "0 5px 20px rgba(0,0,0,.08)",



                transition:
                  "all .25s ease",
              }}
            >


              <div>


                <div
                  style={{
                    fontWeight: 800,

                    fontSize: 14,

                    color:

                      active

                        ? "#fff"

                        :

                        "var(--text-primary)",
                  }}
                >
                  {asset.name}
                </div>



                <div
                  style={{
                    marginTop: 4,

                    fontSize: 11,

                    color:

                      active

                        ? "#bae6fd"

                        :

                        "var(--text-secondary)",
                  }}
                >
                  {asset.type}
                </div>


              </div>




              <div
                style={{
                  padding: "5px 10px",

                  borderRadius: 30,

                  fontSize: 10,

                  fontWeight: 900,


                  background:

                    asset.status === "ACTIVE"

                      ?

                      "rgba(34,197,94,.18)"

                      :

                      "rgba(239,68,68,.18)",



                  border:

                    asset.status === "ACTIVE"

                      ?

                      "1px solid rgba(34,197,94,.35)"

                      :

                      "1px solid rgba(239,68,68,.35)",



                  color:

                    asset.status === "ACTIVE"

                      ?

                      "#22c55e"

                      :

                      "#ef4444",
                }}
              >
                {asset.status}
              </div>



            </div>

          );

        })}


      </div>


    </div>








    {/* ================= DETAILS ================= */}


    {selectedAsset && (

      <div
        style={{
          flex: 1,

          overflowY: "auto",

          padding: "16px",

          scrollbarWidth: "none",
        }}
      >




        {/* MAIN CARD */}


        <div
          style={{
            padding: 18,

            borderRadius: 20,


            background:

              "linear-gradient(135deg,rgba(15,23,42,.85),rgba(30,64,175,.75))",



            border:
              "1px solid rgba(255,255,255,.15)",



            backdropFilter:
              "blur(20px)",



            boxShadow:
              "0 15px 40px rgba(0,0,0,.3)",
          }}
        >


          <div
            style={{
              fontSize: 20,

              fontWeight: 900,

              color: "#fff",
            }}
          >
            {selectedAsset.name}
          </div>



          <div
            style={{
              marginTop: 8,

              fontSize: 11,

              color: "#7dd3fc",

              wordBreak: "break-all",
            }}
          >
            ID : {selectedAsset.id}
          </div>


        </div>






        <div
          style={{
            marginTop: 20,

            fontSize: 12,

            fontWeight: 900,

            letterSpacing: 1,

            color: "var(--accent)",
          }}
        >
          ASSET INFORMATION
        </div>





        <div
          style={{
            marginTop: 12,

            display: "flex",

            flexDirection: "column",

            gap: 9,
          }}
        >


          {[
            ["Type", selectedAsset.type],

            ["Status", selectedAsset.status],

            ["Latitude", selectedAsset.latitude?.toFixed(5)],

            ["Longitude", selectedAsset.longitude?.toFixed(5)],


            [
              "Height",
              selectedAsset.height_m
                ? `${selectedAsset.height_m} m`
                : "--",
            ],


            [
              "Range",
              selectedAsset.range_m
                ? `${selectedAsset.range_m} m`
                : "--",
            ],


            [
              "Bearing",
              selectedAsset.bearing_deg
                ? `${selectedAsset.bearing_deg}°`
                : "--",
            ],


          ].map(([label,value]) => (


            <div
              key={label}

              style={{
                display:"grid",

                gridTemplateColumns:"110px 1fr",

                alignItems:"center",

                padding:"12px 14px",

                borderRadius:14,


                background:
                  "var(--card-bg)",


                border:
                  "1px solid var(--panel-border)",


                backdropFilter:
                  "blur(15px)",


                boxShadow:
                  "0 4px 15px rgba(0,0,0,.05)",
              }}
            >


              <div
                style={{
                  fontSize:12,

                  color:
                    "var(--text-secondary)",

                  fontWeight:600,
                }}
              >
                {label}
              </div>



              <div
                style={{
                  textAlign:"right",

                  fontWeight:900,

                  fontSize:12,

                  color:
                    "var(--text-primary)",
                }}
              >
                {value || "--"}
              </div>


            </div>


          ))}


        </div>






        {/* HEALTH */}


        {nodeHealth && (

          <div
            style={{
              marginTop:18,

              padding:16,

              borderRadius:18,


              background:
                "rgba(14,165,233,.12)",


              border:
                "1px solid rgba(14,165,233,.25)",


              backdropFilter:
                "blur(15px)",
            }}
          >


            <div
              style={{
                fontWeight:900,

                fontSize:12,

                color:
                  "var(--accent)",

                marginBottom:12,
              }}
            >
              🟢 NODE HEALTH
            </div>



            <div style={{fontSize:13,marginBottom:8}}>
              Online :
              <b>
                {" "}
                {nodeHealth.online ? "YES":"NO"}
              </b>
            </div>



            <div style={{fontSize:13,marginBottom:8}}>
              CPU :
              <b>
                {" "}
                {nodeHealth.metrics?.cpu ?? "--"}%
              </b>
            </div>



            <div style={{fontSize:13}}>
              Temperature :
              <b>
                {" "}
                {nodeHealth.metrics?.temperature_c ?? "--"}°C
              </b>
            </div>


          </div>

        )}



      </div>

    )}


  </div>
);
}

function Row({ label, value }: { label: string; value: any }) {
  return (
    <tr>
      <td
        style={{
          color: "#94a3b8",
          padding: "6px 0",
          width: 120,
        }}
      >
        {label}
      </td>

      <td
        style={{
          color: "#fff",
        }}
      >
        {String(value ?? "-")}
      </td>
    </tr>
  );
}
