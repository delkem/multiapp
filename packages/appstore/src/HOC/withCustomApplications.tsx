import * as React from 'react';
import { ApplicationsAvailable } from '@src/graphql/queries';

export type WithCustomApplicationsProps = {
  privateApps: ApplicationsAvailable[],
  loading: boolean,
  /** Reload the list, e.g. after a custom app was added */
  refetchCustomApps: () => void,
};

type CustomApplicationsData = Omit<WithCustomApplicationsProps, 'refetchCustomApps'>;

export default function withCustomApplications(Component: React.Component<any>) {
  return (props: any) => {
    const [data, setData] = React.useState<CustomApplicationsData>({
      privateApps: [],
      loading: true,
    });

    const fetchCustomApps = React.useCallback(() => {
      window.bxApi.applications.getPrivateApps().then(({ body }) => {
        setData({
          privateApps: body.map(app => {
            return {
              id: app.id,
              bxAppManifestURL: `station-manifest://${app.id}`,
              iconURL: app.icon,
              isPrivate: true,
              category: {
                name: 'Miscellaneous',
              },
              name: app.name,
              isChromeExtension: false,
              themeColor: app.theme_color,
              startURL: app.start_url,
            };
          }),
          loading: false,
        });
      }).catch((e) => {
        console.error(e);
        setData(previous => ({ ...previous, loading: false }));
      });
    }, []);

    React.useEffect(fetchCustomApps, [fetchCustomApps]);

    return <Component {...props} {...data} refetchCustomApps={fetchCustomApps} />;
  };
}
