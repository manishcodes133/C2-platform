#pragma once


// CConnectDlg dialog

class CConnectDlg : public CDialog
{
	DECLARE_DYNAMIC(CConnectDlg)

public:
	CConnectDlg(CWnd* pParent = NULL);   // standard constructor
	virtual ~CConnectDlg();

// Dialog Data
	enum { IDD = IDD_CONNECT };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support
	
	DECLARE_MESSAGE_MAP()
public:
	CComboBox m_CbxTLSCombo;
	int m_nTlsType;
	DWORD m_addrNM;
	int m_nNMUnit;
	virtual BOOL OnInitDialog();
	//BOOL m_bTLS;
	afx_msg void OnCbnSelchangeTlsCombo();
};
